// /try: a web chat on the same engine as the text line, so a newsroom can test
// it in a browser with no phone number. Off unless TRY_ENABLED is on. Nothing is
// stored on the server: the conversation lives in the page and is sent back with
// each question. It runs through the same spending guards (kill switch, daily
// ceiling) and a per-visitor daily cap kept under a one-way code of the IP.
import { config } from "./config.js";
import { groundedAnswer, fixed } from "./sms.js";
import { allowTryCall, busyText } from "./guard.js";
import { todayIn } from "./pack.js";
import { isKnownLang, guessLang } from "./lang.js";
import { scrub } from "./prompt.js";
import { esc } from "./desk.js";

export const TRY_MAX_CHARS = 500;

export const tryEnabled = (env) => ["1", "on", "true", "yes"].includes(String(env.TRY_ENABLED || "").toLowerCase());

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

// IPv6 visitors are grouped by their /64 (one household or device gets a whole
// /64, so per-address counting is trivial to dodge); IPv4 stays as is.
export function groupIp(ip) {
  if (!ip.includes(":")) return ip;
  let a = ip.split("%")[0].toLowerCase();
  const v4 = a.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/); // ::ffff:1.2.3.4
  if (v4) {
    const o = v4[2].split(".").map(Number);
    if (o.some((n) => n > 255)) return "";
    a = v4[1] + ((o[0] << 8) | o[1]).toString(16) + ":" + ((o[2] << 8) | o[3]).toString(16);
  }
  const halves = a.split("::");
  if (halves.length > 2) return "";
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return "";
  const groups = [...head, ...Array(fill).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return "";
  return groups.slice(0, 4).map((g) => g.padStart(4, "0")).join(":") + "::/64";
}

// One-way visitor key from the IP: the address itself is never stored.
export async function visitorKey(env, request) {
  const ip = groupIp(request.headers.get("CF-Connecting-IP") || "");
  if (!env.CTX_SALT || !ip) return null;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.CTX_SALT + "try:" + ip));
  return "ctx:try" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Same-origin only: a page on another site can't spend this line's budget.
export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

export async function handleTry(request, env, ctx, path) {
  if (!tryEnabled(env)) return new Response("Not found", { status: 404 });
  if (path === "/try" && request.method === "GET") return tryPage(env);
  if (path === "/try/ask" && request.method === "POST") return tryAsk(request, env);
  return new Response("Not found", { status: 404 });
}

async function tryAsk(request, env) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  let data;
  try {
    const raw = await request.text();
    if (raw.length > 4000) return json({ error: "too long" }, 413);
    data = JSON.parse(raw);
  } catch { return json({ error: "bad request" }, 400); }

  const message = typeof data?.message === "string" ? data.message.trim() : "";
  if (!message) return json({ error: "empty" }, 400);
  if (message.length > TRY_MAX_CHARS) return json({ error: "too long" }, 413);
  const history = (Array.isArray(data.history) ? data.history : []).slice(-3)
    .filter((h) => h && typeof h.q === "string" && typeof h.a === "string")
    .map((h) => ({ q: h.q.slice(0, 300), a: h.a.slice(0, 470) }));

  const cfg = config(env);
  // Fail closed: without CTX_SALT there is no visitor key, so no per-visitor cap.
  const vkey = await visitorKey(env, request);
  if (!env.CTX_SALT || !vkey) return json({ text: busyText(cfg.name), unknown: false, blocked: "unavailable" });
  const gate = await allowTryCall(env, vkey, todayIn(cfg.timezone));
  if (!gate.ok) return json({ text: busyText(cfg.name), unknown: false, blocked: gate.reason });

  const answer = await groundedAnswer(env, cfg, message, history);
  const lang = isKnownLang(answer?.lang) ? answer.lang : (guessLang(message) || "en");
  if (!answer || answer.unknown) {
    return json({ text: scrub(await fixed(env, cfg, lang, "fallback")), unknown: true, lang });
  }
  return json({ text: answer.text, unknown: false, lang });
}

export function tryPage(env) {
  const cfg = config(env);
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cfg.name)}: try it</title><meta name="robots" content="noindex">
<style>body{font:17px/1.55 system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px;color:#1a1a1a;background:#fff}
h1{font-size:1.5em}#log{min-height:160px;margin:16px 0}.q,.a{padding:8px 12px;border-radius:10px;margin:8px 0;white-space:pre-wrap}
.q{background:#e8f0fb;margin-left:15%}.a{background:#f1f1f1;margin-right:15%}.small{font-size:.85em;color:#555}
form{display:flex;gap:8px}input{flex:1;font:inherit;padding:8px}button{font:inherit;padding:8px 14px}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.q{background:#1d3250}.a{background:#222}.small{color:#aaa}input{background:#222;color:#eee}}</style></head>
<body><h1>${esc(cfg.name)}: try it</h1>
<p>Ask in any language. This is the same engine as the text line. It answers only from facts an editor entered, and says so when it doesn't know. An AI writes each reply.</p>
<div id="log" aria-live="polite"></div>
<form id="f"><input id="m" maxlength="${TRY_MAX_CHARS}" autocomplete="off" aria-label="Your question" placeholder="Ask a question"><button>Ask</button></form>
<p class="small">Nothing is saved on our side: this conversation lives in this page and disappears when you close it. In an emergency, call 911. <a href="/privacy">Privacy</a></p>
<script>
const log=document.getElementById("log"),f=document.getElementById("f"),m=document.getElementById("m");let hist=[];
function add(c,t){const d=document.createElement("div");d.className=c;d.textContent=t;log.appendChild(d);return d}
f.addEventListener("submit",async e=>{e.preventDefault();const q=m.value.trim();if(!q)return;m.value="";add("q",q);const w=add("a","...");
try{const r=await fetch("/try/ask",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:q,history:hist})});
const j=await r.json();w.textContent=j.text||"Something went wrong. Try again.";if(j.text&&!j.blocked){hist=hist.concat({q:q,a:j.text}).slice(-3)}}
catch(_){w.textContent="Something went wrong. Try again."}});
</script></body></html>`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}
