# Readers Rep

An open kit for a newsroom text line that answers only from facts an editor has entered, each with a source link and an expiration date. It keeps no phone numbers. It runs on one Cloudflare Worker.

The example deployment is **Notice MN**, a text line for Minnesota in any language. The Minnesota parts are examples. A newsroom changes one settings file, `readers-rep.config.js`, and the line is theirs.

## The idea: a reader's representative

Newsrooms already take questions from readers and mostly can't answer them at scale. A reader's representative is a desk that hears the question, answers what the record supports, and says "we don't know yet" when it doesn't.

This kit is that desk in software, with a human editor in charge:

- A reader texts a question, in whatever language they write in.
- The line answers in one to three sentences, using **only facts the editor has entered**. Each fact has a source link and an expiry date. Expired facts stop being used on their own, so the line can't go stale.
- If the facts don't cover the question, the reader is told so plainly, and the question lands on the editor's **unanswered list**. That list is a reporting assignment queue: what readers actually want to know, in their words.
- The editor adds a fact (with the source) or skips the question. The next reader with the same question gets an answer.

The model is a translator and a writer of plain sentences. It is not a source. Its rules (see `src/prompt.js`) forbid guessing, forbid any phone number, link or date that isn't in a fact, and forbid telling anyone how to vote. It says it is a machine.

## No stored numbers, by design

- A conversation lives **30 minutes** under a one-way code, then erases. The phone number is never written to the database.
- Question text is deleted after **90 days** (`RETENTION_DAYS`).
- Anyone can text FORGET to erase their conversation now, or STOP to opt out.
- `schema.sql` has no column that could hold a number. Read it first; it is short.

## What running it takes

**About an hour a week, one editor, in the operator desk (`/desk`):**

1. **Unanswered questions.** Each is a request. Add a fact from an official record or your own reporting (with the link), or skip it.
2. **Expiring facts** show in yellow a week ahead. Re-check the source, then keep it or retire it.
3. **Coming up.** Add what is worth noticing next week: meetings, deadlines, elections, service changes.

Languages: it replies in whatever language a reader writes in. Fixed messages (welcome, help, opt-out) are written in English and Spanish; Somali, Hmong and S'gaw Karen have keywords and get a machine translation of the English until a native reviewer edits them in the desk, which marks them "not reviewed." Languages with less training data will read rougher.

## Set it up in an afternoon

You need: a Cloudflare account, an SMS provider account (Twilio today), an Anthropic API key, and Node 18+.

1. **Get the code** and run the tests: `npm test`. No accounts or secrets needed.
2. **Make it yours: edit `readers-rep.config.js`.** This is the one settings file. Service name, your organization, your newsroom name and URL, contact email, your region, your time zone, and the suggested-facts feeds. Everything place-specific is in this file.
3. **Create storage:**
   ```
   npx wrangler@4 login
   npx wrangler@4 d1 create readers-rep          # paste the database_id into wrangler.toml
   npx wrangler@4 kv namespace create NOTICE_CTX  # paste the id into wrangler.toml
   npm run db:init                                # creates the tables
   npm run db:seed                                # optional: example starter facts (they are Minnesota facts: replace them)
   ```
4. **Set secrets** (each command prompts for the value; `.env.example` explains each one):
   ```
   npx wrangler@4 secret put ANTHROPIC_API_KEY
   npx wrangler@4 secret put TWILIO_AUTH_TOKEN
   npx wrangler@4 secret put CTX_SALT        # any long random string
   npx wrangler@4 secret put DESK_PASSWORD
   ```
5. **Deploy:** `npm run deploy`. It prints your address, like `https://readers-rep.<you>.workers.dev`. Open it for the public page, and `/desk` (any user name, your password) for the desk.
6. **The phone number:** buy a local number from your SMS provider. In the US, register it for A2P 10DLC before it can text the public (business profile, then a campaign; approval takes days to weeks, so start early). Use the `/terms` and `/privacy` pages in the registration. Then set the number's webhooks:
   - **A message comes in:** `POST https://<your address>/sms`
   - **A call comes in:** `POST https://<your address>/voice`
   Put the number in `smsNumber` in `readers-rep.config.js` and deploy again so the public page shows it.
7. **Test:** text HI, then a question your facts answer, then one they don't. The second should land in the desk's unanswered list. You can also turn on the `/try` web chat to test with no phone number (below).

If texts get no reply, the usual cause is the webhook URL: the provider signs the exact URL it calls, so it must match your address exactly (https, `/sms`, no extra slash).

## The one settings file

`readers-rep.config.js` holds: `serviceName`, `operatorName`, `partnerName`, `partnerUrl`, `supportUrl`, `contactEmail`, `smsNumber`, `region`, `timezone`, `model`, and `feeds`. Defaults are the Notice MN example. Secrets never go in it; they go in `wrangler secret` (see `.env.example`).

## Costs

Rough, and your providers' price lists govern.

- **AI model (paid today):** the default is a small Anthropic model, a fraction of a cent per answer. The daily ceiling (`DAILY_MODEL_CALLS`) and per-person cap bound the spend. Keywords never call a model.
- **SMS provider (paid today):** Twilio at about a cent per message segment each way, plus the number and carrier-registration fees.
- **Hosting:** Cloudflare's free tier covers small traffic.
- **Open-model option (planned):** the model call is isolated in one function (`callModel` in `src/sms.js`). A model-agnostic layer so a newsroom can point it at an open model it hosts or rents is planned, not built. Today it speaks to Anthropic's API only. If you want to build that layer, see CONTRIBUTING.md.

## Status

Version 2.0. Built for and tested on the Notice MN example deployment. The tests (`npm test`) run offline with no secrets. The eval harness (`eval/`) needs a model key and an up-to-date fact pack to score answers; its question set is synthetic.

## License

Apache-2.0. Copyright 2026 Derek Simmons. See `LICENSE` and `NOTICE`.

---

## Optional settings

These are not listed in `wrangler.toml` by default. To use one, add the line under `[vars]` and deploy again. Values are always quoted strings. Defaults apply when a line is absent.

```
CONV_DAILY_CAP = "30"        # answers per person per day
DAILY_MODEL_CALLS = "1000"   # answers per day across the whole line
KILL_SWITCH = "on"           # pauses AI answers; keywords still work
TRY_ENABLED = "on"           # turns on the /try web chat (off by default)
TRY_DAILY_CAP = "15"         # answers per visitor per day on /try
TRY_DAILY_CEILING = "200"    # answers per day across all of /try (separate from DAILY_MODEL_CALLS)
TRANSLATE_LANGS = ""         # extra language codes allowed for machine translation (e.g. "om,ti")
SUGGEST_FEEDS = "off"        # stops the daily suggested-facts pull
```

## Spending guards

Free-text questions cost a model call each; keywords (HI, HELP, STOP...) never do. Three guards sit in front of the model:

- **Per-person daily cap:** `CONV_DAILY_CAP` (default 30 answers a day per person, counted under the same one-way code, never the number).
- **Daily ceiling:** `DAILY_MODEL_CALLS` (default 1000 answers a day across the whole line; at the default small model that is on the order of a dollar). It counts calls, not dollars: multiply by your model's price to set it.
- **Kill switch:** the first box on the desk ("Pause AI answers now"), or set `KILL_SWITCH = "on"` and deploy.

When a guard trips, the person gets a short English message (built in, no model call) that points to 911 and STOP, and keywords keep working. The counters live in the same KV store as conversations and expire in two days. KV isn't atomic, so the counts can run slightly over under heavy simultaneous traffic: it is a ceiling, not an invoice. If KV is not bound the caps can't count and the line stays open.

---

## Try it in a browser (`/try`)

A web chat on the same engine, so a newsroom can test answers with no phone number. It is **off by default**: set `TRY_ENABLED = "on"` in `[vars]` and deploy. Then open `https://<your address>/try`.

- Nothing is stored on the server. The conversation lives in the page and is sent back with each question.
- It uses the same guards as the text line: the kill switch and the daily ceiling, plus its own budget, separate from the text line's: a per-visitor daily cap (`TRY_DAILY_CAP`, default 15 answers) and a /try-only daily ceiling (`TRY_DAILY_CEILING`, default 200). Visitors are counted under a one-way code of the IP address (IPv6 grouped by /64; the address is never stored). Without `CTX_SALT`, /try refuses to answer.
- It only accepts requests from its own page (same origin), up to 500 characters a question.
- Questions asked here are not added to the desk's unanswered list, so demos don't crowd out real requests.

## Suggested facts (desk section 1b)

The daily job (the existing cron) reads two public sources and drops candidates in a queue: upcoming Saint Paul City Council and commission meetings (Legistar's open JSON API) and the headlines on the Minnesota Department of Health news page. Those two are the example deployment's feeds; they are set in `readers-rep.config.js` (`feeds`), and either can be turned off or pointed at your own council. Each suggestion shows in the desk with its source link. **Review and add** opens the normal add-fact form prefilled; you check the source, rewrite it as a plain sentence and press Add fact. **Skip** removes it for good (a link is only ever suggested once). Suggestions never reach the line on their own, and they are erased after 60 days.

- Existing databases need `npm run db:init` once to create the `suggestions` table (safe to re-run). Until then the desk simply shows an empty queue.
- Set `SUGGEST_FEEDS = "off"` in `[vars]` to stop the pull.
- Other sources are not wired in: see `content/sources.md` for what the example deployment found.
- The page-listing readers (MDH) break if the agency redesigns its page; the desk will just go quiet. The log of a failed feed is not kept anywhere yet.

## How it decides what to say

- **Keywords answer instantly, with no AI:** HI or JOIN (welcome), HELP, STOP, FORGET (erase now), HOW, REQUEST plus a place (asks for coverage), and a language: ESPANOL, SOOMAALI, HMOOB, KAREN.
- **Everything else goes to the AI with only the facts in force today.** Rules: never guess; no phone number, link or date that isn't in a fact; reply in the person's language in plain words; one to three sentences; neutral, never telling anyone how to vote; it's a machine and says so. If the facts don't answer it, the person gets "we don't know, an editor will see it," and the question goes to the desk.

## Files

| File | What it is |
|---|---|
| `src/sms.js` | The text line |
| `src/prompt.js` | The rules the AI answers under |
| `src/lang.js` | Languages and the fixed messages |
| `src/pack.js` | Facts in force, expiry |
| `src/guard.js` | Spending guards: caps, daily ceiling, kill switch |
| `src/try.js` | The `/try` web chat (off by default) |
| `src/suggest.js` | Suggested-facts job: official feeds into the desk queue |
| `src/desk.js` | The operator desk |
| `src/pages.js` | Public, privacy and terms pages |
| `readers-rep.config.js` | **The one settings file** |
| `src/config.js` | Reads the settings file (and optional environment overrides) |
| `schema.sql`, `content/seed.sql` | Database tables, example starter facts |
| `test/run.mjs` | Tests (`npm test`) |
