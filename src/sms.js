// The text line: keywords first (deterministic, no model), then grounded answers.
import { config } from "./config.js";
import { LANGS, MESSAGES, langFromKeyword, guessLang, langName, isKnownLang } from "./lang.js";
import { activeFacts, defang, formatPack, loadFacts, todayIn } from "./pack.js";
import { systemPrompt, parseReply, scrub } from "./prompt.js";
import { allowModelCall, busyText } from "./guard.js";

const CTX_TTL = 1800; // 30 minutes, then the conversation is gone.

export async function handleSms(request, env, ctx) {
  const rawBody = await request.text();
  if (!(await validTwilio(request, rawBody, env.TWILIO_AUTH_TOKEN))) {
    return new Response("forbidden", { status: 403 });
  }
  const cfg = config(env);
  const form = new URLSearchParams(rawBody);
  const body = (form.get("Body") || "").trim();
  const upper = body.toUpperCase();
  const from = form.get("From") || "";

  // Private mode: when ALLOWED_SENDERS (a secret, comma-separated E.164 numbers)
  // is set, everyone else gets silence - no reply, no log, no model call.
  if (!senderAllowed(env, from)) return twiml([]);

  const key = env.CTX_SALT && from ? await ctxKey(env.CTX_SALT, from) : null;
  const state = (key && env.NOTICE_CTX && (await env.NOTICE_CTX.get(key, "json").catch(() => null))) || { lang: null, history: [] };
  const save = (s) => key && env.NOTICE_CTX && ctx.waitUntil(env.NOTICE_CTX.put(key, JSON.stringify(s), { expirationTtl: CTX_TTL }).catch(() => {}));
  const lang = state.lang || guessLang(body) || "en";
  const say = (k, l = lang) => fixed(env, cfg, l, k);

  // Carrier-level keywords. Twilio Advanced Opt-Out also handles STOP.
  if (["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(upper)) return twiml([await say("stop")]);
  if (upper === "FORGET") {
    if (key && env.NOTICE_CTX) await env.NOTICE_CTX.delete(key).catch(() => {});
    return twiml([await say("forget")]);
  }
  if (upper === "HELP" || upper === "INFO") return twiml([await say("help")]);
  if (["HOW", "ABOUT", "WHO"].includes(upper)) return twiml([await say("how")]);
  if (["JOIN", "START", "HI", "HELLO", "UNSTOP"].includes(upper)) {
    return twiml([await say("welcome"), await say("menu")]);
  }
  const picked = langFromKeyword(upper);
  if (picked) {
    save({ ...state, lang: picked });
    return twiml([await say("welcome", picked)]);
  }
  if (upper.startsWith("REQUEST")) {
    const place = body.replace(/^request/i, "").trim().slice(0, 100);
    if (place) logQuestion(env, ctx, { lang, question: "REQUEST: " + place, reply: "(coverage request)", answered: 0 });
    return twiml([await say("request_ack")]);
  }

  // Free text costs money: check the kill switch and the caps first.
  const gate = await allowModelCall(env, key, todayIn(cfg.timezone));
  if (!gate.ok) return twiml([busyText(cfg.name)]);

  // Free text: grounded answer from the pack, in the person's language.
  const answer = await groundedAnswer(env, cfg, body, state.history);
  const replyLang = isKnownLang(answer?.lang) ? answer.lang : lang;
  if (!answer || answer.unknown) {
    const text = await say("fallback", replyLang);
    logQuestion(env, ctx, { lang: replyLang, question: body.slice(0, 600), reply: text, answered: 0 });
    save({ lang: replyLang, history: [...state.history, { q: body.slice(0, 300), a: text }].slice(-3) });
    return twiml([text]);
  }
  logQuestion(env, ctx, { lang: replyLang, question: body.slice(0, 600), reply: answer.text, answered: 1 });
  save({ lang: replyLang, history: [...state.history, { q: body.slice(0, 300), a: answer.text.slice(0, 470) }].slice(-3) });
  return twiml([answer.text]);
}

export function senderAllowed(env, from) {
  const list = (env.ALLOWED_SENDERS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.length === 0 || list.includes(from);
}

export async function groundedAnswer(env, cfg, body, history = []) {
  if (!env.ANTHROPIC_API_KEY || !body) return null;
  const today = todayIn(cfg.timezone);
  const facts = activeFacts(await loadFacts(env), today);
  const todayLong = new Date().toLocaleDateString("en-US", { timeZone: cfg.timezone, weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const prior = history.map((h) => `them: ${defang(h.q)}\nyou: ${defang(h.a)}`).join("\n");
  const user = (prior ? `<prior_messages untrusted="true">\n${prior}\n</prior_messages>\n\n` : "") +
    `<latest_message>\n${body.slice(0, 500).replace(/[<>]/g, "")}\n</latest_message>`;
  const raw = await callModel(env, cfg, systemPrompt(cfg, formatPack(facts), todayLong), user, 300);
  if (raw == null) return null;
  const parsed = parseReply(raw);
  return { ...parsed, text: scrub(parsed.text) };
}

// Fixed messages: reviewed override in D1 > built-in text > machine
// translation of the English (cached in D1 as unreviewed for a human to fix).
export async function fixed(env, cfg, lang, key) {
  const fill = (s) => s.replaceAll("{name}", cfg.name).replaceAll("{region}", cfg.region);
  if (env.DB) {
    const row = await env.DB.prepare("SELECT text FROM messages WHERE lang = ? AND key = ?").bind(lang, key).first().catch(() => null);
    if (row?.text) return fill(row.text);
  }
  const built = MESSAGES[lang]?.[key];
  if (built) return fill(built);
  const english = fill(MESSAGES.en[key] || "");
  if (lang === "en" || !isKnownLang(lang) || !env.ANTHROPIC_API_KEY) return english;
  // Machine translation only for our languages plus the operator's allowlist,
  // and only inside the daily model budget; otherwise the English text goes out.
  if (!LANGS[lang] && !(cfg.translateLangs || []).includes(lang)) return english;
  const gate = await allowModelCall(env, null, todayIn(cfg.timezone));
  if (!gate.ok) return english;
  const raw = await callModel(
    env, cfg,
    `Translate this SMS from a civic information service into ${langName(lang)}. Plain words, same meaning, keep keywords in capital letters (STOP, JOIN, FORGET, HELP) and the service name exactly as written. Output only the translation.`,
    english, 300
  );
  const text = raw ? scrub(raw) : english;
  // Cache it unreviewed; the desk lists it for a native speaker to correct.
  if (raw && env.DB) {
    await env.DB.prepare("INSERT OR IGNORE INTO messages (lang, key, text, reviewed) VALUES (?, ?, ?, 0)")
      .bind(lang, key, text).run().catch(() => {});
  }
  return text;
}

export async function callModel(env, cfg, system, user, maxTokens) {
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    // Read every text block: newer models can open with a thinking block, and
    // reading only content[0] once took a whole line down for ten days.
    return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim() || null;
  } catch {
    return null;
  }
}

function logQuestion(env, ctx, { lang, question, reply, answered }) {
  if (!env.DB) return;
  ctx.waitUntil(
    env.DB.prepare("INSERT INTO questions (lang, question, reply, answered) VALUES (?, ?, ?, ?)")
      .bind(lang, question, reply, answered).run().catch(() => {})
  );
}

export function twiml(messages) {
  const esc = (m) => m.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><Response>${messages.map((m) => `<Message>${esc(m)}</Message>`).join("")}</Response>`,
    { headers: { "Content-Type": "text/xml" } }
  );
}

// One-way key: SHA-256(salt + number). The number itself never reaches storage.
export async function ctxKey(salt, from) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + from));
  return "ctx:" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Twilio signature: HMAC-SHA1 of the webhook URL + sorted params. request.url
// must byte-match the URL configured in Twilio (watch http vs https, trailing /).
export async function validTwilio(request, rawBody, authToken) {
  const signature = request.headers.get("X-Twilio-Signature");
  if (!signature || !authToken) return false;
  const params = new URLSearchParams(rawBody);
  let data = request.url;
  for (const k of [...params.keys()].sort()) data += k + params.get(k);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(sig)));
  if (expected.length !== signature.length) return false;
  let r = 0;
  for (let i = 0; i < expected.length; i++) r |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return r === 0;
}
