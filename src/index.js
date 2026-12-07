// Readers Rep: one Cloudflare Worker runs the text line, the public pages and
// the operator desk. See README.md to set it up.
import { handleSms, twiml } from "./sms.js";
import { handleDesk } from "./desk.js";
import { homePage, privacyPage, termsPage } from "./pages.js";
import { config } from "./config.js";
import { handleTry } from "./try.js";
import { refreshSuggestions } from "./suggest.js";
import { todayIn } from "./pack.js";

// Escape text going into XML (the /voice reply).
export function xmlEsc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

// Headers on every response; the desk also gets a strict CSP (it has no scripts,
// only inline styles and same-origin forms) and can't be framed.
export function withSecurityHeaders(res, path) {
  const out = new Response(res.body, res);
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("X-Frame-Options", "DENY");
  out.headers.set("Referrer-Policy", "no-referrer");
  if (path === "/desk" || path.startsWith("/desk/")) {
    out.headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  }
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    return withSecurityHeaders(await route(request, env, ctx, path), path);
  },

  // Daily: erase question text past the retention window. Nothing else is kept.
  async scheduled(_event, env, ctx) {
    if (!env.DB) return;
    const days = Math.max(1, Number(env.RETENTION_DAYS || 90));
    ctx.waitUntil(env.DB.prepare("DELETE FROM questions WHERE ts < datetime('now', ?)").bind(`-${days} days`).run());
    // Pull official feeds into the desk's suggestion queue (never into the facts).
    ctx.waitUntil(refreshSuggestions(env, todayIn(config(env).timezone)).catch(() => {}));
  },
};

async function route(request, env, ctx, path) {
  {
    if (request.method === "POST" && (path === "/sms" || path === "/")) return handleSms(request, env, ctx);
    if (path === "/voice") {
      // It's a text line; say so, and send a text so the caller lands in the welcome.
      const name = xmlEsc(config(env).name);
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><Response><Say>This is ${name}. This number works by text, not by phone. We just sent you a text.</Say><Sms>${name}: Text HI to start, or ask a question in your own words. Text STOP to opt out.</Sms></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }
    if (path === "/desk" || path.startsWith("/desk/")) return handleDesk(request, env);
    if (path === "/try" || path === "/try/ask") return handleTry(request, env, ctx, path);
    if (path === "/privacy") return privacyPage(env);
    if (path === "/terms") return termsPage(env);
    if (path === "/") return homePage(env);
    return new Response("Not found", { status: 404 });
  }
}

export { twiml };
