// The operator desk: the weekly work of running the line, on one page.
// Protected by HTTP Basic auth; the password is the DESK_PASSWORD secret.
import { config } from "./config.js";
import { LANGS, MESSAGES, langName, isKnownLang } from "./lang.js";
import { expiringSoon, loadFacts, todayIn } from "./pack.js";
import { groundedAnswer, fixed } from "./sms.js";
import { guardStatus, setKill } from "./guard.js";

const TOPICS = ["local", "elections", "deadlines", "services", "safety", "fixes", "fraud", "other"];
const KEYS = Object.keys(MESSAGES.en);
export const MAX_MESSAGE = 1000; // saved fixed messages: longest allowed

export async function handleDesk(request, env) {
  if (!(await authorized(request, env))) {
    return new Response("Sign in", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="desk", charset="UTF-8"' } });
  }
  if (!env.DB) return new Response("The D1 database isn't bound. See README, step 3.", { status: 500 });
  const url = new URL(request.url);
  const cfg = config(env);
  const today = todayIn(cfg.timezone);

  if (request.method === "POST") {
    // Browsers resend Basic-auth credentials on cross-site form posts, so a
    // hostile page could drive an editor's browser. Accept same-origin only.
    if (!sameOrigin(request, url)) return new Response("Forms must be sent from the desk itself.", { status: 403 });
    const f = await request.formData();
    const action = f.get("action");
    if (action === "add_fact") {
      const fact = cleanFact(f, today);
      if (fact.error) return page(cfg, `<p class="err">${esc(fact.error)}</p><p><a href="/desk">Back</a></p>`);
      await env.DB.prepare("INSERT INTO facts (topic, place, text, source_url, as_of, expires, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(fact.topic, fact.place, fact.text, fact.source_url, fact.as_of, fact.expires, fact.added_by).run();
      if (f.get("question_id")) await env.DB.prepare("UPDATE questions SET status = 'added' WHERE id = ?").bind(Number(f.get("question_id"))).run();
      if (f.get("suggestion_id")) await env.DB.prepare("UPDATE suggestions SET status = 'added' WHERE id = ?").bind(Number(f.get("suggestion_id"))).run();
    } else if (action === "skip_suggestion") {
      await env.DB.prepare("UPDATE suggestions SET status = 'skipped' WHERE id = ?").bind(Number(f.get("id"))).run();
    } else if (action === "retire_fact") {
      const y = new Date(today + "T12:00:00Z"); y.setUTCDate(y.getUTCDate() - 1);
      await env.DB.prepare("UPDATE facts SET expires = ? WHERE id = ?").bind(y.toISOString().slice(0, 10), Number(f.get("id"))).run();
    } else if (action === "extend_fact") {
      const exp = String(f.get("expires") || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) await env.DB.prepare("UPDATE facts SET expires = ?, as_of = ? WHERE id = ?").bind(exp, today, Number(f.get("id"))).run();
    } else if (action === "skip_question") {
      await env.DB.prepare("UPDATE questions SET status = 'skipped' WHERE id = ?").bind(Number(f.get("id"))).run();
    } else if (action === "save_message") {
      const lang = String(f.get("lang")), key = String(f.get("key")), text = String(f.get("text") || "").trim().slice(0, MAX_MESSAGE);
      if (isKnownLang(lang) && lang !== "en" && KEYS.includes(key) && text) {
        await env.DB.prepare("INSERT INTO messages (lang, key, text, reviewed, updated_at) VALUES (?, ?, ?, ?, datetime('now')) ON CONFLICT(lang, key) DO UPDATE SET text = excluded.text, reviewed = excluded.reviewed, updated_at = excluded.updated_at")
          .bind(lang, key, text, f.get("reviewed") ? 1 : 0).run();
      }
    } else if (action === "kill") {
      await setKill(env, f.get("on") === "1");
    } else if (action === "test") {
      const q = String(f.get("q") || "").slice(0, 500);
      const a = await groundedAnswer(env, cfg, q, []);
      const shown = !a ? "(No answer: check the ANTHROPIC_API_KEY secret.)" : a.unknown ? await fixed(env, cfg, a.lang || "en", "fallback") + "   [counted as unanswered]" : a.text;
      return page(cfg, `<h2>Test answer</h2><p><b>Asked:</b> ${esc(q)}</p><p><b>Reply${a?.lang ? " (" + esc(a.lang) + ")" : ""}:</b> ${esc(shown)}</p><p><a href="/desk">Back to the desk</a></p>`);
    }
    return Response.redirect(url.origin + "/desk", 303);
  }

  const facts = await loadFacts(env);
  const live = facts.filter((x) => x.expires >= today);
  const soon = expiringSoon(facts, today, 7);
  const { results: open } = await env.DB.prepare("SELECT id, ts, lang, question FROM questions WHERE answered = 0 AND status = 'new' ORDER BY id DESC LIMIT 50").all();
  // A missing table (database made before suggestions existed) must not break the desk.
  const sugg = await env.DB.prepare("SELECT id, source, topic, place, text, source_url, event_date, expires FROM suggestions WHERE status = 'new' AND (expires IS NULL OR expires >= ?) ORDER BY event_date, id LIMIT 40")
    .bind(today).all().catch(() => ({ results: [] }));
  const { results: stats } = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(answered) AS a FROM questions WHERE ts >= datetime('now', '-7 days')").all();
  const { results: msgs } = await env.DB.prepare("SELECT lang, key, text, reviewed FROM messages").all();
  const s = stats?.[0] || { n: 0, a: 0 };
  const g = await guardStatus(env, today);
  const guardBox = `<h2>0. Spending guard</h2>
    <p class="stats">Today: <b>${g.used}</b> of <b>${g.daily}</b> AI answers used. Each person: up to <b>${g.conv}</b> a day.
    The line is <b>${g.killed ? "PAUSED (free-text questions get a busy message; keywords still work)" : "on"}</b>.</p>
    ${g.envKill ? "<p>The KILL_SWITCH setting is on. Turn it off in the Cloudflare settings to resume.</p>" : g.hasKv
      ? `<form method="post"><input type="hidden" name="action" value="kill"><input type="hidden" name="on" value="${g.killed ? "0" : "1"}"><button>${g.killed ? "Resume the line" : "Pause AI answers now"}</button></form>`
      : "<p>The KV store isn't bound, so the caps and the pause button can't work. See README, step 3.</p>"}`;

  const qRows = (open || []).map((q) => `
    <tr><td>${esc(q.ts.slice(0, 16))}</td><td>${esc(q.lang || "")}</td><td>${esc(q.question)}</td>
    <td><details><summary>Add a fact</summary>${factForm(today, q.id)}</details>
    <form method="post"><input type="hidden" name="action" value="skip_question"><input type="hidden" name="id" value="${q.id}"><button>Skip</button></form></td></tr>`).join("");

  const sRows = (sugg?.results || []).map((s) => `
    <tr><td>${esc(s.event_date || "")}</td><td>${esc(s.place)}</td><td>${esc(s.text)}<br><a href="${esc(s.source_url)}">${esc(s.source_url)}</a></td>
    <td><details><summary>Review and add</summary>${factForm(today, null, { place: s.place, topic: s.topic, text: s.text, source_url: s.source_url, expires: s.expires, suggestionId: s.id })}</details>
    <form method="post"><input type="hidden" name="action" value="skip_suggestion"><input type="hidden" name="id" value="${s.id}"><button>Skip</button></form></td></tr>`).join("");

  const fRows = live.map((x) => `
    <tr class="${soon.includes(x) ? "soon" : ""}"><td>${esc(x.place)}</td><td>${esc(x.topic)}</td><td>${esc(x.text)}<br><a href="${esc(x.source_url)}">${esc(x.source_url)}</a></td><td>${esc(x.as_of)}</td><td>${esc(x.expires)}</td>
    <td><form method="post"><input type="hidden" name="action" value="extend_fact"><input type="hidden" name="id" value="${x.id}"><input type="date" name="expires" value="${esc(x.expires)}"><button>Re-checked; keep until</button></form>
    <form method="post"><input type="hidden" name="action" value="retire_fact"><input type="hidden" name="id" value="${x.id}"><button>Retire</button></form></td></tr>`).join("");

  const reviewed = Object.fromEntries((msgs || []).map((m) => [m.lang + "." + m.key, m]));
  const seenLangs = [...new Set([...Object.keys(LANGS), ...(msgs || []).map((m) => m.lang)])].filter((l) => l !== "en" && isKnownLang(l));
  const mRows = seenLangs.flatMap((l) => KEYS.map((k) => {
    const row = reviewed[l + "." + k];
    const text = row?.text || MESSAGES[l]?.[k] || "";
    const status = row?.reviewed ? "reviewed" : text ? "draft, needs native review" : "not translated yet (machine translation on first use)";
    return `<tr><td>${esc(LANGS[l]?.native || langName(l))}</td><td>${esc(k)}</td><td><form method="post"><input type="hidden" name="action" value="save_message"><input type="hidden" name="lang" value="${l}"><input type="hidden" name="key" value="${k}">
      <textarea name="text" rows="3">${esc(text)}</textarea><br><small>English: ${esc(MESSAGES.en[k])}</small><br>
      <label><input type="checkbox" name="reviewed" ${row?.reviewed ? "checked" : ""}> Reviewed by a native speaker</label> <button>Save</button></form></td><td>${esc(status)}</td></tr>`;
  })).join("");

  return page(cfg, `${guardBox}
    <p class="stats">Last 7 days: <b>${s.n || 0}</b> questions, <b>${s.a || 0}</b> answered. Facts in force: <b>${live.length}</b>. Expiring within a week: <b>${soon.length}</b>.</p>
    <h2>1. Questions the line couldn't answer (${(open || []).length})</h2>
    <p>Each one is a chance to add a fact. Add it from an official record or your own reporting, with the link. Skip anything out of scope.</p>
    <table><tr><th>When</th><th>Lang</th><th>Question</th><th></th></tr>${qRows || '<tr><td colspan="4">Nothing waiting.</td></tr>'}</table>
    <h2>1b. Suggested from official sources (${(sugg?.results || []).length})</h2>
    <p>Pulled daily from public feeds. Nothing here reaches the line until you open it, check the source, fix the wording and press Add fact.</p>
    <table><tr><th>Date</th><th>Place</th><th>Suggestion and source</th><th></th></tr>${sRows || '<tr><td colspan="4">Nothing suggested.</td></tr>'}</table>
    <h2>2. Add a fact</h2>${factForm(today)}
    <h2>3. Facts in force (${live.length})</h2>
    <p>Yellow rows expire within a week: re-check the source, then keep or retire.</p>
    <table><tr><th>Place</th><th>Topic</th><th>Fact and source</th><th>Checked</th><th>Expires</th><th></th></tr>${fRows}</table>
    <h2>4. Try a question</h2>
    <form method="post"><input type="hidden" name="action" value="test"><input name="q" size="60" placeholder="Ask in any language"> <button>Ask</button></form>
    <h2>5. Fixed messages, by language</h2>
    <p>Welcome, help and opt-out texts. Have a native speaker correct each one and tick "reviewed."</p>
    <table><tr><th>Language</th><th>Message</th><th>Text</th><th>Status</th></tr>${mRows}</table>`);
}

function factForm(today, questionId, pre = {}) {
  const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 30);
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(pre.expires || "") && pre.expires >= today ? pre.expires : d.toISOString().slice(0, 10);
  const topic = TOPICS.includes(pre.topic) ? pre.topic : "other";
  return `<form method="post" class="fact">
    <input type="hidden" name="action" value="add_fact">${questionId ? `<input type="hidden" name="question_id" value="${questionId}">` : ""}${pre.suggestionId ? `<input type="hidden" name="suggestion_id" value="${Number(pre.suggestionId)}">` : ""}
    <label>Place <input name="place" value="${esc(pre.place || "STATEWIDE")}" required></label>
    <label>Topic <select name="topic">${TOPICS.map((t) => `<option${t === topic ? " selected" : ""}>${t}</option>`).join("")}</select></label><br>
    <label>Fact, one plain sentence <textarea name="text" rows="2" required>${esc(pre.text || "")}</textarea></label><br>
    <label>Source link <input name="source_url" type="url" size="50" value="${esc(pre.source_url || "")}" required></label><br>
    <label>Checked on <input type="date" name="as_of" value="${today}" required></label>
    <label>Stop using after <input type="date" name="expires" value="${expires}" required></label>
    <label>Your initials <input name="added_by" size="4"></label>
    <button>Add fact</button></form>`;
}

export function cleanFact(f, today) {
  const fact = {
    topic: TOPICS.includes(String(f.get("topic"))) ? String(f.get("topic")) : "other",
    place: String(f.get("place") || "STATEWIDE").trim().toUpperCase().slice(0, 80) || "STATEWIDE",
    text: String(f.get("text") || "").replace(/\s+/g, " ").trim().slice(0, 600),
    source_url: String(f.get("source_url") || "").trim(),
    as_of: String(f.get("as_of") || today),
    expires: String(f.get("expires") || ""),
    added_by: String(f.get("added_by") || "").trim().slice(0, 20),
  };
  if (!fact.text) return { error: "The fact is empty." };
  if (!/^https?:\/\/\S+$/.test(fact.source_url)) return { error: "Every fact needs a source link (http or https)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fact.as_of) || !/^\d{4}-\d{2}-\d{2}$/.test(fact.expires)) return { error: "Dates must be YYYY-MM-DD." };
  if (fact.expires < fact.as_of) return { error: "The stop date is before the checked date." };
  return fact;
}

export function sameOrigin(request, url) {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("Origin");
  if (origin) return origin === url.origin;
  const referer = request.headers.get("Referer");
  if (referer) return referer.startsWith(url.origin + "/");
  return false; // no provenance at all: refuse
}

// Compare SHA-256 digests of the UTF-8 strings: constant length, so nothing
// leaks the password's length, and non-Latin passwords work.
export async function authorized(request, env) {
  const pass = env.DESK_PASSWORD;
  if (!pass) return false;
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let decoded = "";
  try {
    const bin = atob(h.slice(6));
    decoded = new TextDecoder("utf-8").decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch { return false; }
  const given = decoded.slice(decoded.indexOf(":") + 1);
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(pass)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let r = 0;
  for (let i = 0; i < x.length; i++) r |= x[i] ^ y[i];
  return r === 0;
}

export function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function page(cfg, inner) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cfg.name)} desk</title><meta name="robots" content="noindex">
<style>body{font:15px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#1a1a1a}
table{border-collapse:collapse;width:100%;margin:8px 0 24px}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}
tr.soon{background:#fff7d6}textarea{width:100%}label{display:inline-block;margin:4px 8px 4px 0}.stats{background:#f3f3f3;padding:8px}.err{color:#a00}
form{margin:2px 0}button{cursor:pointer}</style></head><body><h1>${esc(cfg.name)}: operator desk</h1>${inner}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
