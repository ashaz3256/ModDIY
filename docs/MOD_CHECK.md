# Is my mod legal? (/mod-check)

A free public page for UK drivers: pick one or more mods and see, for each, whether it can fail the MOT, whether it
is legal on the road, whether to tell your insurer and whether DVLA needs to know. Every line links the official
source. It is guidance, not legal advice, and says so. Built for Google traffic ("is limo tint legal uk") and TikTok
(share links), and it leads into the studio and fitters.

## Where it lives
- `public/mod-check.js`: the list (`MODS`, 38 mods in 7 groups), `modRule(id)`, `answers()`, `searchMods()`,
  `checkMods()`, `parseShare()`, `shareText()` and the tint maths `tintThrough()`. No DOM, so the page and
  `test/mod-check.test.mjs` both import it.
- Studio mods (wrap, body kit, LED bulbs, lowering, rear tint and so on) point at their entry in `public/road-legal.js`
  with `studio: [cat, key]`, so a fix there shows on both pages. The other mods (exhaust, decat, DPF, EGR, remap,
  pops and bangs, induction kit, engine swap, front and windscreen tint, HID, coloured bulbs, smoked lights,
  underglow, alloys, spacers, cut springs, air ride, decals, steering wheel, bucket seats, plates, horns) have their
  own lines.
- `public/mod-check.html`: search, chips by group (coloured dot = level), a card per picked mod, a sticky bar with
  the tally and Share, the window tint calculator, and a short FAQ.

## Levels
The studio's three (`ok`, `care`, `law`) plus `no`: "Fails MOT or illegal", for things the MOT fails outright or that
are an offence on the road (decat, DPF/EGR delete, HID kits, coloured headlamps, cut springs, airbag-less wheel, show
plates, two-tone horns).

## Links and counting
- `/mod-check?m=decat,front-tint` opens with those mods picked (known ids only, at most 12). `?q=tint` fills the
  search. `?ref=tiktok` is kept, so site.js counts the visit for TikTok. Ids are used in links: never rename one.
- Counted with the existing `legal_checked` event (once per page view), so no database change; the stats page splits
  it by path.

## Sources (checked 15 December 2026)
Everything in docs/ROAD_LEGAL.md, plus:
- DVSA MOT inspection manual sections 4 (4.1.4, 4.2.3, 4.3.3), 5 (5.2.1-5.2.3, 5.3.1, 5.3.5), 7 (7.1.2, 7.1.5,
  7.1.6) and 8 (8.1.1, 8.2.1.1, 8.2.1.2, 8.2.2.1, 8.2.2.2).
- GOV.UK diesel particulate filters guidance note (DVSA): removal breaks C&U reg 61A, fines up to £1,000 for a car.
  The page is dated 2013 but not withdrawn. (GOV.UK's "Modifying your vehicle's emissions" was withdrawn on
  21 July 2026 pending a consultation, so it is not cited.)
- Construction and Use Regulations 1986, regs 37 (horns), 54 (silencers), 61A (emissions), 97 (avoidable noise).
- Lighting Regulations 1989, regs 11 and 16.
- GOV.UK V5C changes: colour, engine, cylinder capacity, fuel type.
- GOV.UK displaying number plates: fine up to £1,000, MOT fail.
- Financial Ombudsman insight on car modifications (1 October 2024): tints, alloys, exhausts, remaps; the remap case
  where voiding was upheld; an air filter not treated as a modification.
- Consumer Insurance (Disclosure and Representations) Act 2012, s.2.

Things we deliberately do not claim because no official page says them: a legal wheel size, a spacer rule, a
specific underglow ban (we explain the colour rules instead), 3D/4D plate details, and any glass transmission figure
(the calculator's 80% is labelled as an example).

## Adding a mod
Add an entry to `MODS` with a new id, a `group`, search words in `also`, and either `studio: [cat, key]` or
`level`, `mot`, `law`, `insurer`, `insurerNote`, `sources` (ids from `SOURCES`). The test fails on a missing line,
an unofficial source or a duplicate id.
