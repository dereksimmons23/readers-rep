// The fact pack: loading, expiry, and the text the model is allowed to use.

export function todayIn(tz, now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return now.toLocaleDateString("en-CA", { timeZone: tz });
}

// Facts still in force on `today` (inclusive of the expiry day).
export function activeFacts(rows, today) {
  return rows.filter((f) => f.text && f.source_url && f.as_of <= today && f.expires >= today);
}

// Facts expiring within `days` - the desk's "check these" list.
export function expiringSoon(rows, today, days = 7) {
  const limit = new Date(today + "T12:00:00Z");
  limit.setUTCDate(limit.getUTCDate() + days);
  const end = limit.toISOString().slice(0, 10);
  return rows.filter((f) => f.expires >= today && f.expires <= end);
}

// Text from the database or from a conversation goes to the model as data.
// Collapse newlines (so a fact can't start a fake line) and drop angle brackets
// (so it can't pose as a tag).
export function defang(s) {
  return String(s ?? "").replace(/\s+/g, " ").replace(/[<>]/g, "").trim();
}

export function formatPack(facts) {
  if (!facts.length) return "(No facts are in force right now. Answer every question with the fallback.)";
  const byPlace = {};
  for (const f0 of facts) {
    const f = { ...f0, place: defang(f0.place), topic: defang(f0.topic), text: defang(f0.text), source_url: defang(f0.source_url), as_of: defang(f0.as_of) };
    (byPlace[f.place] ||= []).push(f);
  }
  const places = Object.keys(byPlace).sort((a, b) =>
    a === "STATEWIDE" ? -1 : b === "STATEWIDE" ? 1 : a.localeCompare(b)
  );
  return places
    .map((p) =>
      `${p}:\n` +
      byPlace[p].map((f) => `- [${f.topic}] ${f.text} (source: ${f.source_url}; checked ${f.as_of})`).join("\n")
    )
    .join("\n");
}

export async function loadFacts(env) {
  if (!env.DB) return [];
  const { results } = await env.DB.prepare(
    "SELECT id, topic, place, text, source_url, as_of, expires FROM facts ORDER BY place, topic, id"
  ).all();
  return results || [];
}
