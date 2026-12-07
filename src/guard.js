// Cost guards: a per-conversation daily cap, a global daily ceiling on model
// calls, and a kill switch. Counters live in KV under one-way keys (never a
// phone number) and expire on their own. KV isn't atomic, so the counts are
// close, not exact: a ceiling, not an invoice. If KV is missing or errors, the
// guard lets the message through rather than taking the line down.

export const DEFAULT_CONV_CAP = 30;      // model answers per person per day
export const DEFAULT_DAILY_CEILING = 1000; // model answers across the whole line per day
const KILL_KEY = "guard:kill";

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && v !== "" && v != null ? Math.floor(n) : d;
};

export function limits(env) {
  return { conv: num(env.CONV_DAILY_CAP, DEFAULT_CONV_CAP), daily: num(env.DAILY_MODEL_CALLS, DEFAULT_DAILY_CEILING) };
}

// The message when the guard says no. Built in, English, no model call (the
// whole point is not to spend). It still points to 911 and STOP.
export function busyText(name) {
  return `${name} can't answer more questions right now. Please try again tomorrow. In an emergency, call 911. Text STOP to opt out.`;
}

export async function isKilled(env) {
  if (["1", "on", "true", "yes"].includes(String(env.KILL_SWITCH || "").toLowerCase())) return true;
  if (!env.NOTICE_CTX) return false;
  try { return (await env.NOTICE_CTX.get(KILL_KEY)) === "1"; } catch { return false; }
}

export async function setKill(env, on) {
  if (!env.NOTICE_CTX) return false;
  if (on) await env.NOTICE_CTX.put(KILL_KEY, "1");
  else await env.NOTICE_CTX.delete(KILL_KEY);
  return true;
}

// Decide whether one more model answer is allowed, and count it if so.
// `convKey` is the one-way conversation key (or null); `today` is YYYY-MM-DD.
// Returns { ok: true } or { ok: false, reason: "killed" | "conversation" | "daily" }.
export async function allowModelCall(env, convKey, today) {
  if (await isKilled(env)) return { ok: false, reason: "killed" };
  const kv = env.NOTICE_CTX;
  if (!kv) return { ok: true };
  const { conv, daily } = limits(env);
  try {
    const dayKey = `guard:day:${today}`;
    const dayCount = Number(await kv.get(dayKey)) || 0;
    if (dayCount >= daily) return { ok: false, reason: "daily" };
    let convCount = 0;
    const cKey = convKey ? `guard:conv:${convKey.replace(/^ctx:/, "")}:${today}` : null;
    if (cKey) {
      convCount = Number(await kv.get(cKey)) || 0;
      if (convCount >= conv) return { ok: false, reason: "conversation" };
    }
    await kv.put(dayKey, String(dayCount + 1), { expirationTtl: 172800 });
    if (cKey) await kv.put(cKey, String(convCount + 1), { expirationTtl: 172800 });
  } catch { /* fail open */ }
  return { ok: true };
}

// For the desk: today's count against the ceiling, and whether the switch is on.
export async function guardStatus(env, today) {
  const { conv, daily } = limits(env);
  let used = 0;
  if (env.NOTICE_CTX) { try { used = Number(await env.NOTICE_CTX.get(`guard:day:${today}`)) || 0; } catch { /* ignore */ } }
  return { killed: await isKilled(env), used, daily, conv, hasKv: !!env.NOTICE_CTX, envKill: ["1", "on", "true", "yes"].includes(String(env.KILL_SWITCH || "").toLowerCase()) };
}

// /try gets its own budget, separate from the text line: a per-visitor daily
// cap (TRY_DAILY_CAP) and a /try-only daily ceiling (TRY_DAILY_CEILING), so web
// visitors can never use up the SMS budget. Same kill switch.
export const DEFAULT_TRY_CAP = 15;
export const DEFAULT_TRY_CEILING = 200;

export async function allowTryCall(env, visitorKey, today) {
  if (await isKilled(env)) return { ok: false, reason: "killed" };
  const kv = env.NOTICE_CTX;
  if (!kv) return { ok: true };
  const cap = num(env.TRY_DAILY_CAP, DEFAULT_TRY_CAP);
  const ceiling = num(env.TRY_DAILY_CEILING, DEFAULT_TRY_CEILING);
  try {
    const dayKey = `guard:tryday:${today}`;
    const dayCount = Number(await kv.get(dayKey)) || 0;
    if (dayCount >= ceiling) return { ok: false, reason: "daily" };
    let convCount = 0;
    const cKey = visitorKey ? `guard:tryconv:${visitorKey.replace(/^ctx:/, "")}:${today}` : null;
    if (cKey) {
      convCount = Number(await kv.get(cKey)) || 0;
      if (convCount >= cap) return { ok: false, reason: "conversation" };
    }
    await kv.put(dayKey, String(dayCount + 1), { expirationTtl: 172800 });
    if (cKey) await kv.put(cKey, String(convCount + 1), { expirationTtl: 172800 });
  } catch { /* fail open, like the text line */ }
  return { ok: true };
}
