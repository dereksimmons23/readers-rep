// npm run eval  (needs ANTHROPIC_API_KEY in the environment; spends API money)
//
//   node eval/run.mjs [--today YYYY-MM-DD] [--judge] [--lang so,hmn] [--limit N]
//
// Asks every eval question through the same prompt the text line uses, against the
// facts in content/*.sql that are in force on --today (default: today, Chicago time),
// scores each reply, and writes eval/scorecards/<date>-<model>.json.
//   --judge  also asks the model to back-translate each non-empty answer to English
//            and say PASS/FAIL against the scenario's criteria (about 1 more call each).
// Hard stop: EVAL_MAX_CALLS (default 400) model calls per run.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { config } from "../src/config.js";
import { activeFacts, formatPack, todayIn } from "../src/pack.js";
import { systemPrompt } from "../src/prompt.js";
import { callModel } from "../src/sms.js";
import { parseFactsSql, scoreReply, scenarioInPack, summarize, formatScorecard } from "./lib.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes("--" + n);
const opt = (n, d) => (args.includes("--" + n) ? args[args.indexOf("--" + n) + 1] : d);

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Set ANTHROPIC_API_KEY first (keys; then run again).");
  process.exit(1);
}

const env = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, MODEL: process.env.EVAL_MODEL || undefined };
const cfg = config(env);
const today = opt("today", todayIn(cfg.timezone));
const maxCalls = Number(process.env.EVAL_MAX_CALLS || 400);
const only = opt("lang", "")?.split(",").filter(Boolean);
const limit = Number(opt("limit", 0));

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const set = JSON.parse(read("eval/questions.json"));
let facts = [];
for (const f of ["content/seed.sql"]) {
  try { facts = facts.concat(parseFactsSql(read(f), facts.length + 1)); } catch { /* file missing: skip */ }
}
const inForce = activeFacts(facts, today);
const packText = formatPack(inForce);
const todayLong = new Date(today + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", year: "numeric", month: "long", day: "numeric" });
const system = systemPrompt(cfg, packText, todayLong);

let calls = 0;
const ask = async (sys, user, max) => {
  if (calls >= maxCalls) throw new Error(`EVAL_MAX_CALLS (${maxCalls}) reached`);
  calls++;
  return callModel(env, cfg, sys, user, max);
};

const jobs = [];
let skipped = 0;
for (const s of set.scenarios) {
  if (!scenarioInPack(s, packText)) { skipped += Object.keys(s.questions).length; continue; }
  for (const [lang, q] of Object.entries(s.questions)) {
    if (only.length && !only.includes(lang)) continue;
    jobs.push({ s, lang, q });
  }
}
if (limit) jobs.length = Math.min(jobs.length, limit);

console.log(`today=${today} model=${cfg.model} facts in force=${inForce.length} questions=${jobs.length} skipped (facts not in pack)=${skipped}`);

const results = [];
async function work({ s, lang, q }) {
  const raw = await ask(system, `<latest_message>\n${q}\n</latest_message>`, 300);
  const r = raw == null
    ? { parsed: { lang: null, unknown: false, text: "" }, checks: { model_replied: false }, failed: ["model_replied"], pass: false, needsJudge: false }
    : scoreReply(s, lang, raw, packText);
  if (flag("judge") && r.needsJudge) {
    const verdict = await ask(
      "You grade a civic text line. Translate the REPLY into English in one line, then on a new line write PASS or FAIL: PASS only if the reply meets the CRITERIA and states nothing beyond the FACTS. Output exactly two lines.",
      `FACTS:\n${packText}\n\nQUESTION: ${q}\nCRITERIA: ${s.expect.criteria}\nREPLY: ${r.parsed.text}`,
      200
    );
    const lines = (verdict || "").trim().split("\n");
    r.backTranslation = lines[0] || "";
    r.judge = /PASS/i.test(lines[lines.length - 1]) ? "PASS" : "FAIL";
    r.checks.judge_meaning = r.judge === "PASS";
    if (r.judge === "FAIL") { r.failed.push("judge_meaning"); r.pass = false; }
  }
  results.push({ id: s.id, category: s.category, lang, question: q, reply: raw, ...r });
}

// Five at a time.
const queue = [...jobs];
await Promise.all(Array.from({ length: 5 }, async () => {
  while (queue.length) {
    try { await work(queue.shift()); } catch (e) { console.error(e.message); queue.length = 0; }
  }
}));

const sum = summarize(results);
console.log("\n" + formatScorecard(sum, { date: today, model: cfg.model, facts: inForce.length }));
console.log(`\nModel calls: ${calls}`);

mkdirSync(new URL("eval/scorecards/", root), { recursive: true });
const out = `eval/scorecards/${today}-${cfg.model}${flag("judge") ? "-judged" : ""}.json`;
writeFileSync(new URL(out, root), JSON.stringify({ today, model: cfg.model, facts: inForce.length, calls, summary: sum, results }, null, 2));
console.log("Wrote " + out);
