// Public pages: what it is, privacy, SMS terms.
import { config } from "./config.js";
import { esc } from "./desk.js";
import { settings } from "./config.js";

const INTRO = {
  en: `Everything worth noticing in ${settings.region}, in your language. Text a question - what your city or school board is about to decide, what got fixed, elections, deadlines, services, scams going around - and get an answer from official records.`,
  es: `Todo lo que vale la pena saber en ${settings.region}, en su idioma. Pregunte lo que su ciudad o junta escolar va a decidir, lo que se arregló, elecciones, plazos, servicios y estafas que circulan, y reciba una respuesta basada en registros oficiales.`,
};

export function homePage(env) {
  const cfg = config(env);
  const num = cfg.number ? `<p class="num">Text <b>HI</b> to <a href="sms:${esc(cfg.number)}">${esc(prettyNumber(cfg.number))}</a></p>` : "";
  return html(cfg.name, `
    <h1>${esc(cfg.name)}</h1>
    <p>${esc(INTRO.en)}</p>${num}
    <p lang="es">${esc(INTRO.es)}</p>
    <p class="langs">Ask in any language. Af-Soomaali: SOOMAALI · Hmoob: HMOOB · ကညီ: KAREN · Español: ESPANOL</p>
    <ul>
      <li>Answers come only from official records${cfg.partnerName ? " and " + esc(cfg.partnerName) + " reporting" : ""}. If we don't know, we say so.</li>
      <li>An AI writes each reply. It never takes sides.</li>
      <li>We keep no phone numbers. Conversations erase after 30 minutes. Text FORGET to erase now.</li>
      <li>Text STOP anytime to opt out.</li>
    </ul>
    <p class="small">Operated by ${esc(cfg.operator)}. <a href="/privacy">Privacy</a> · <a href="/terms">SMS terms</a>${cfg.supportUrl ? ` · <a href="${esc(cfg.supportUrl)}">Support this service</a>` : ""}</p>`);
}

export function privacyPage(env) {
  const cfg = config(env);
  const days = Number(env.RETENTION_DAYS || 90);
  return html(`${cfg.name} privacy`, `
    <h1>Privacy</h1>
    <p><b>We don't keep your phone number.</b> To follow a conversation, we store it for 30 minutes under a one-way code made from your number and a secret. The code can't be turned back into your number. After 30 minutes it erases itself. Text FORGET to erase it right away.</p>
    <p><b>We keep the words of questions</b> (never who asked) so editors can see what people need and add answers. They are deleted after ${days} days.</p>
    <p><b>We don't sell, share or advertise.</b> Message text passes through our texting provider and our AI provider to produce a reply.</p>
    <p>Questions: ${cfg.contactEmail ? `<a href="mailto:${esc(cfg.contactEmail)}">${esc(cfg.contactEmail)}</a>` : esc(cfg.operator)}.</p>
    <p><a href="/">Back</a></p>`);
}

export function termsPage(env) {
  const cfg = config(env);
  return html(`${cfg.name} SMS terms`, `
    <h1>SMS terms</h1>
    <p>${esc(cfg.name)} is an informational text service operated by ${esc(cfg.operator)}. You opt in by texting the number. Message frequency varies with what you ask; we don't send marketing.</p>
    <p>Text <b>HELP</b> for help and <b>STOP</b> to opt out at any time. Message and data rates may apply. Carriers are not liable for delayed or undelivered messages.</p>
    <p>Answers come from the official records and reporting we hold and may not cover your situation. For emergencies, call 911.</p>
    <p><a href="/">Back</a></p>`);
}

function prettyNumber(n) {
  const d = n.replace(/\D/g, "").replace(/^1/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : n;
}

function html(title, inner) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(INTRO.en)}">
<style>body{font:17px/1.55 system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px;color:#1a1a1a;background:#fff}
h1{font-size:1.6em}.num{font-size:1.3em}.langs{font-size:1.05em}.small{font-size:.85em;color:#555}a{color:#0b5cad}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.small{color:#aaa}a{color:#7db7ff}}</style></head>
<body>${inner}</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
