# Source map: official feeds for the desk

Checked 2026-11-09 (from the day's research note, `content/research/2026-11-09.md`). **Verified** means a page was fetched that day. **Unconfirmed** means a lead nobody has tested yet. Nothing here is a fact for the pack; it says where suggested facts could come from. Every suggestion still needs an editor's approval, a source link and an expiration date.

## Ready now

| Source | Access | Status | Link (checked 2026-11-09) |
|---|---|---|---|
| Saint Paul City Council | Legistar Web API, JSON | **Verified, with a caveat.** The test call returned 2010 records. Use `$orderby=EventDate desc` and a date filter before trusting it. | https://webapi.legistar.com/v1/stpaul/events?$top=2 |
| MN Secretary of State news | No RSS or Atom feed. Page scrape, or GovDelivery email sign-up | **Verified.** Newest releases dated 2026-11-04 and 2026-11-03. | https://www.sos.mn.gov/about-the-office/news-room |

Sign-up page for SOS email: https://public.govdelivery.com/accounts/MNSOS/subscriber/new

## Leads to test

| Source | Access | Status | Link (checked 2026-11-09) |
|---|---|---|---|
| Minneapolis City Council | The Legistar slug `minneapolismn` returned an empty array. Real system not yet found; check the council's own site. | **Verified: no data under that slug.** | https://webapi.legistar.com/v1/minneapolismn/events?$top=2 |
| MN Attorney General (scam alerts) | No feed or subscribe link found. A monthly "Scam Stopper" series exists. The fetched page showed only 2019 items, so check the listing page for dated releases. | **Unconfirmed** | https://www.ag.state.mn.us/Office/Communications/ |
| MnDOT / 511 MN | No official developer API found. Sister 511 sites run a keyed API, so Minnesota may offer one; ask MnDOT for a key and terms. Third-party aggregators are not official sources. | **Unconfirmed** | https://511mn.org/developers/doc |
| MN Dept. of Health | Email subscriptions through GovDelivery. No RSS found. | **Unconfirmed** for RSS | https://www.health.mn.gov/news/subscribe.html |
| MN Dept. of Human Services | Email subscriptions. News releases stay on the site one year only (from a search summary, not confirmed), so the desk must capture them in time. A fetch hit a bot check, so scraping may be blocked. | **Unconfirmed** | https://mn.gov/dhs/media/news/ |
| School districts | Not researched. Needs a short list first: Minneapolis, St. Paul, and the districts serving the communities you cover. | **Open** | none yet |

## What this means for Tue Nov 10 (suggested facts)

1. **Start with Saint Paul Legistar.** It is the only machine-readable feed confirmed so far. Confirm date ordering first.
2. **One inbox for the email-only sources.** SOS, MDH and DHS look email-only, so a dedicated inbox the desk reads could cover all three. That is a design call, and it means an inbox someone has to own. Try `/rss` and `/feed` URL variants on each site before committing to it.
3. **Open questions:** Minneapolis council data source, dated AG release list, an official MnDOT feed, the school district list.
4. **Never unattended.** Suggestions land in a queue. Nothing reaches the line until an editor approves it.
