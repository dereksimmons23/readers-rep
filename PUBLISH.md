# Publish checklist (for Derek)

Nothing here has been pushed. No GitHub repo exists yet. This folder is a clean copy with its own fresh git history.

## Commands

Run from this folder (`~/Desktop/apps/readers-rep-public`):

```
git status                      # should be clean, one commit on main
npm test                        # 56 pass, no secrets needed
gitleaks git .                  # should say: no leaks found
gh repo create readers-rep --public --source . --push \
  --description "An open kit for a newsroom text line that answers only from editor-entered facts. No stored phone numbers."
```

(`--source . --push` pushes the single initial commit. Add `--license` is not needed; LICENSE is already here.)

## What's in

`src/` (the Worker), `test/`, `eval/` (harness plus a synthetic question set), `schema.sql`, `content/seed.sql` (8 example Minnesota facts) and `content/sources.md`, `readers-rep.config.js` (the one settings file), `wrangler.toml`, `.env.example`, `README.md`, `CONTRIBUTING.md`, `LICENSE` (Apache-2.0), `NOTICE` (copyright 2026 Derek Simmons), `package.json`, `.gitignore`.

## What was left out

`.dev.vars`, `wrangler.private.toml`, `.wrangler/`, `logs/`, `CLAUDE.md`, `HANDOFF.md`, `PLAN.md`, `content/research/` (nightly research notes), `content/starter-sahan.sql` (partner-specific starter facts), `scripts/` (the overnight build runner and its launchd plist, with local paths), and the old git history (it holds nightly-build commit messages).

## Scrub

- Phone number, account IDs, API base URLs tied to his accounts: none were in tracked source. The live number was never in the repo. Test numbers are fictional (+1555555xxxx).
- Place, newsroom, model and feeds now live in `readers-rep.config.js`. Welcome texts, public page and AI rules read the region from it. The Saint Paul Legistar feed and MDH reader remain as the example, switchable in that file.
- The operator name defaults to "Your Organization". "Notice MN" appears only as the example service name.

## Scan result

gitleaks (no-git and git modes): no leaks found. Grep for sk-, Twilio SIDs, JWTs, supabase refs, emails, phone patterns: only fictional 555 numbers, a public state energy-assistance line in the seed facts (800-657-3710), and placeholder emails in comments.

## Known limits

- Only the Anthropic API is wired in. "Open-model option planned" is stated honestly in the README; the model call is isolated in `callModel` (`src/sms.js`).
- The MDH news reader is Minnesota-specific (regex); other agencies need their own reader.
- Seed facts and the eval question set are Minnesota examples; the seed's election facts are expired.
- Untested live: the refactor to the settings file passes the 56 offline tests but has not been deployed.
