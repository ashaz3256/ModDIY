# Insurance quote links

Where: under the MOT and legal check in the studio (whole build, or one mod insurers want to hear about) and on
`/mod-check` once a picked mod is one to tell your insurer about. Code: `lib/insurance.mjs` (list and tagging),
`GET /api/insurance` (server.mjs), `public/insurance-quotes.js` (the box). A click counts as `insurance_clicked`
("Clicks to an insurer" on /stats). Nothing about the build or the car is sent to the insurer.

## Who is listed and how each can pay (checked 15 Dec 2026)

| Insurer | Kind | Programme | How to switch on |
|---|---|---|---|
| GoCompare | comparison | Awin advertiser 117439, CPA (rate in Awin), 30-day cookie | Join on Awin, then add `gocompare` to `AWIN_PROGRAMMES` |
| MoneySuperMarket | comparison | Awin advertiser 12049, about £4.20 per completed car insurance application | Join on Awin, then add `moneysupermarket` to `AWIN_PROGRAMMES` |
| Adrian Flux | specialist broker | No network programme; runs direct partnerships with clubs and sites | Ask them for a partner link, put it in `INSURANCE_LINKS` |
| Keith Michaels | specialist broker | None found publicly | Ask; `INSURANCE_LINKS` if they give one |
| Greenlight | specialist broker | None found publicly | Ask; `INSURANCE_LINKS` if they give one |

`AWIN_PUBLISHER_ID` is the same Awin ID the parts links use. `INSURANCE_LINKS` is JSON, for example
`{"adrianflux":"https://your-partner-link"}`, and wins over Awin for the ids it sets. Only https links to a public host
are accepted; anything else leaves the plain link in place.

Until an ID is set every link is a plain link (no commission, no "may pay ModDIY" line). Once one is tagged it gets
`rel="sponsored"` and the box says some links may pay ModDIY a commission.

## Rules for the copy
- ModDIY does not sell, arrange or recommend insurance and must not say it does: advising on or arranging insurance
  is FCA-regulated. Keep the box to plain links and the "not recommendations" line. No prices, no "cheapest", no "best".
- Comparison sites pay per completed quote/application; Awin's terms for MoneySuperMarket ban PPC on their brand,
  email marketing and Facebook promotion of the link.
