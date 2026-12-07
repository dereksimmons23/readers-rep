// READERS REP: THE ONE SETTINGS FILE.
//
// A newsroom edits this file and the line is theirs. Everything that is
// specific to a place, a newsroom or a deployment lives here. The values below
// are the example deployment ("Notice MN", a text line for Minnesota). Replace
// them, then deploy. Secrets (API keys, auth tokens, the desk password) never
// go in this file; see .env.example.
//
// Any value can also be overridden by an environment variable of the same name
// in wrangler.toml [vars] (see src/config.js), which is handy for testing.

export default {
  // ---- Who you are ----
  serviceName: "Notice MN",              // shown in every text and on the public page
  operatorName: "Your Organization",     // the legal operator named on the privacy and terms pages
  partnerName: "",                       // your newsroom, e.g. "The Example Gazette" (optional)
  partnerUrl: "",                        // your newsroom's web address (optional)
  supportUrl: "",                        // donate / membership page (optional)
  contactEmail: "",                      // shown on the privacy page, e.g. "tips@example.org"
  smsNumber: "",                         // your texting number once bought, e.g. "+15555550123"

  // ---- Where you are ----
  region: "Minnesota",                   // the place the line covers, used in welcome texts and the AI's rules
  timezone: "America/Chicago",           // IANA time zone; decides what "today" means for expiry

  // ---- The AI ----
  model: "claude-haiku-5-5",             // the model that writes answers (default: a small, cheap one)

  // ---- Suggested-facts feeds (the daily job; every one is optional) ----
  // Each suggestion lands in the desk queue. Nothing reaches readers until an editor approves it.
  feeds: {
    // A city or county council that publishes on Legistar. The slug is the first part of
    // https://<slug>.legistar.com. Set to "" to turn it off.
    legistar: { slug: "stpaul", label: "Saint Paul", place: "SAINT PAUL" },
    // A public agency's news listing page. The reader in src/suggest.js expects the
    // Minnesota Department of Health layout; a different agency needs its own small reader.
    // Set to null to turn it off.
    agencyNews: {
      source: "mdh",
      name: "Minnesota Department of Health",
      baseUrl: "https://www.health.mn.gov",
      listPath: "/news/pressrel/index.html",
    },
  },
};
