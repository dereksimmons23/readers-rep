// Suggested facts: a daily job reads official feeds and drops candidates in a
// queue. An editor approves (the desk's normal add-fact form, prefilled),
// edits or skips. Nothing here ever touches the facts table, so nothing
// reaches the line unapproved.
import { defang } from "./pack.js";
import { settings } from "./config.js";

// Feeds come from readers-rep.config.js. Both are optional.
const LEG = settings.feeds?.legistar || null;
const NEWS = settings.feeds?.agencyNews || null;
const LEGISTAR_BASE = LEG ? `https://webapi.legistar.com/v1/${LEG.slug}/events` : "";
const LEGISTAR_CALENDAR = LEG ? `https://${LEG.slug}.legistar.com/Calendar.aspx` : "";
const NEWS_BASE = NEWS ? NEWS.baseUrl : "";
const NEWS_LIST = NEWS ? NEWS.baseUrl + NEWS.listPath : "";
export const KEEP_DAYS = 60; // suggestions older than this are erased

function addDays(ymd, n) {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Upcoming council meetings, soonest first. The OData filter is Legistar's
// documented v1 syntax but has not been run against the live API (the plain
// call returns 2010 records oldest first), so the parser re-checks dates too.
export function legistarUrl(today, days = 21) {
  const filter = `EventDate ge datetime'${today}' and EventDate lt datetime'${addDays(today, days)}'`;
  return `${LEGISTAR_BASE}?$filter=${encodeURIComponent(filter)}&$orderby=${encodeURIComponent("EventDate asc")}&$top=60`;
}

function clock(t) {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(t || "").trim());
  return m ? `${Number(m[1])}:${m[2]} ${m[3].toUpperCase()}` : "";
}

function dayName(ymd) {
  return new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

// The event's own page when Legistar gives one; otherwise the calendar with
// the event id as a fragment, so each suggestion keeps a distinct link.
function safeLegistarLink(u, id) {
  try {
    const url = new URL(String(u || ""));
    if (url.protocol === "https:" && /(^|\.)legistar\.com$/.test(url.hostname)) return url.href;
  } catch { /* fall through */ }
  return `${LEGISTAR_CALENDAR}#event-${String(id).replace(/\W/g, "")}`;
}

// Legistar events -> suggestions for meetings in the next `days` days.
export function suggestFromLegistar(events, today, days = 21) {
  if (!Array.isArray(events)) return [];
  const end = addDays(today, days);
  const out = [];
  for (const e of events) {
    const date = String(e?.EventDate || "").slice(0, 10);
    const body = defang(e?.EventBodyName).slice(0, 80);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date >= end || !body || e.EventId == null) continue;
    const when = clock(e.EventTime);
    const where = defang(e.EventLocation).slice(0, 100);
    const text = `The ${LEG.label} ${body} meets on ${dayName(date)}${when ? " at " + when : ""}${where ? ", " + where : ""}. Check the agenda before you go; times and rooms can change.`;
    out.push({
      source: `${LEG.slug}-legistar`, topic: "local", place: LEG.place, text,
      source_url: safeLegistarLink(e.EventInSiteURL, e.EventId), event_date: date, expires: date,
    });
  }
  return out;
}

// The example agency news reader (Minnesota Department of Health). The listing page has no feed. Release URLs end in an MMDDYY stamp
// (e.g. /news/pressrel/2026/rural111926.html), which gives the date and a
// stable key to de-duplicate on.
export function suggestFromMdh(html, today, days = 14) {
  const out = [];
  const seen = new Set();
  const re = /<a\b[^>]*href="((?:https:\/\/www\.health\.mn\.gov)?\/news\/pressrel\/(\d{4})\/[a-z0-9_-]*?(\d{2})(\d{2})(\d{2})\.html)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || "")))) {
    const [, href, year, mm, dd, yy, inner] = m;
    if (year.slice(2) !== yy) continue;
    const date = `${year}-${mm}-${dd}`;
    const asDate = new Date(date + "T12:00:00Z");
    if (Number.isNaN(asDate.getTime()) || asDate.toISOString().slice(0, 10) !== date) continue;
    if (date > today || date < addDays(today, -days)) continue;
    const url = href.startsWith("/") ? NEWS_BASE + href : href;
    if (seen.has(url)) continue;
    const title = defang(inner.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ")).slice(0, 200);
    if (!title) continue;
    seen.add(url);
    out.push({
      source: NEWS.source, topic: "services", place: "STATEWIDE",
      text: `${NEWS.name}, ${date}: ${title}. (Headline only; read the release and write the fact in your own words.)`,
      source_url: url, event_date: date, expires: addDays(date, 30),
    });
  }
  return out;
}

// Pull every feed, insert new candidates. Existing source_url rows are
// ignored, so skipped suggestions stay skipped. One feed failing never stops
// the others. Returns counts for the log.
export async function refreshSuggestions(env, today, fetchImpl = fetch) {
  const res = { added: 0, errors: [] };
  if (!env.DB || String(env.SUGGEST_FEEDS || "").toLowerCase() === "off") return res;
  const jobs = [
    ...(LEG ? [[`${LEG.slug}-legistar`, async () => {
      const r = await fetchImpl(legistarUrl(today), { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return suggestFromLegistar(await r.json(), today);
    }]] : []),
    ...(NEWS ? [[NEWS.source, async () => {
      const r = await fetchImpl(NEWS_LIST);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return suggestFromMdh(await r.text(), today);
    }]] : []),
  ];
  for (const [name, run] of jobs) {
    try {
      for (const s of await run()) {
        const r = await env.DB.prepare(
          "INSERT OR IGNORE INTO suggestions (source, topic, place, text, source_url, event_date, expires) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).bind(s.source, s.topic, s.place, s.text, s.source_url, s.event_date, s.expires).run();
        if (r?.meta?.changes) res.added += r.meta.changes;
      }
    } catch (err) {
      res.errors.push(`${name}: ${String(err?.message || err).slice(0, 80)}`);
    }
  }
  await env.DB.prepare("DELETE FROM suggestions WHERE created_at < datetime('now', ?)").bind(`-${KEEP_DAYS} days`).run();
  return res;
}
