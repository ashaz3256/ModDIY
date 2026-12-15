# MOT and legal check

Every mod in the studio says what the MOT, the law and insurers make of it, with links to the official source. One
line sits under the options for the tab you are on ("MOT & law" opens the detail), each build-sheet line has a coloured
dot, and "MOT check" in the build sheet opens the whole build with a few common traps. It is guidance, not legal
advice, and says so.

The public page /mod-check (docs/MOD_CHECK.md) shows the same lines for anyone, plus mods the studio does not
build, and reads them from this file.

## Where it lives
- `public/road-legal.js`: the rules as data, plus `ruleFor(cat, key)`, `checkBuild(picks)` and `summaryLine()`. No
  DOM, so the studio imports it in the browser and `test/road-legal.test.mjs` imports it in Node.
- `public/studio.html`: `drawLaw()` (the line under the options), `openLegal()` (the dialog), the dot in each
  build-sheet line, and the summary under "Render this angle".

## Levels
| Level | Shown as | Meaning |
|---|---|---|
| `ok` | Cosmetic (green) | nothing in the MOT or the law turns on it if fitted neatly |
| `care` | MOT checks this (amber) | fine when fitted properly, but the MOT checks something it touches |
| `law` | Legal limit (red) | a legal limit applies: wrong is an MOT fail or an offence |

Each entry also says whether to tell the insurer (`yes` when the Financial Ombudsman lists it, `ask` when minor) and
whether the V5C may need updating (`dvla`).

## Sources (checked 9 December 2026)
- DVSA MOT inspection manual for cars, sections 0, 1, 3, 4, 5, 6, 7 and 8 (section numbers are quoted in the text).
- DVSA MOT Special Notice 05/26: approved LEDr bulbs in halogen headlamps accepted from 14 October 2026 with the
  approval sticker; HID conversions still fail.
- GOV.UK: tinted vehicle windows (75% windscreen, 70% front sides, from 1 April 1985; rear unrestricted).
- GOV.UK: V5C changes (colour must be updated). It does not mention partial wraps, and the roof entry says so.
- GOV.UK: displaying number plates (fine up to £1,000 and MOT fail).
- Road Vehicles Lighting Regulations 1989, regs 11 and 16; Construction and Use Regulations 1986, reg 54.
- Financial Ombudsman Service, "Car modifications can wreck insurance" (30 September 2024).

## Adding a mod
Add a line under `RULES.cats` (or `RULES.mods` for one option) with `level`, `mot`, `law`, `insurer`, `insurerNote`
and `sources`. The test fails if a catalogue option has no entry, a source is not an official page, or a source is
never cited. Recheck `CHECKED` and the sources when the MOT manual changes.
