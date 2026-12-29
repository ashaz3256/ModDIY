# See a mod on your car (`/garage`)

The main thing on the site: say which mod you want, add a photo, see an AI picture of it on your car, then change it.

1. **Ask.** `public/mod-ask.js` turns plain words ("bronze wheels and lowered") into options from
   `data/mods-catalogue.json`. No AI call and no cost. Colours that are not on the menu are keys like `wheels:gold`. The
   names and the sentence the AI sees come from a fixed list, so nothing a visitor types reaches the prompt.
2. **Photo.** Shrunk to 1,280 px, people blurred (`/scan/detect.js`) and number plates blanked (`public/plates.js`), all on
   the device. It leaves the tab only when a picture is asked for, and is not saved.
   Plates are looked for on a 2,560 px copy: rows of dark characters on an even white or yellow patch, and yellow plate-shaped
   patches with lettering. That covers the cars behind as well. It misses white-on-black plates, fewer than three characters
   and steep angles, so "Cover a number plate" lets people drag a box over one until the first picture is made.
3. **Picture.** `POST /api/preview` (`lib/studio/preview.js`). Before/after slider, earlier pictures kept as thumbnails.
   Going back to a set of mods already made is free.
   Now and then the AI hands the photo back unchanged. For wheels, wraps and roofs `lib/studio/changed.mjs` compares the two,
   and if nothing changed the server asks once more with the better model. If that is no better the page says the AI hardly
   changed anything, never "Your picture is ready". Small changes such as lowering are not judged.
   Sometimes it also writes made-up letters on a plate we blanked, which could be somebody's real number. The page remembers
   where plates were covered (`covered`), looks at those spots on the finished picture and blanks them again (`coverAgain`).
   Lowering does not work: tried with firmer wording and with the better model, and the car stays at the same height. The page
   says so, and does not spend a picture on lowering alone. It stays in the build plan.
4. **Edit.** On the same photo, by asking again ("make the wheels gold") or picking from the list. The 3D studio is left out
   on purpose for now: the owner is not happy with the models (28 December 2026).
5. **Get the build plan** (docs/BUILD_PLAN.md): the order to fit them, who should do each, tools, MOT, insurance and prices. The car and mods go with you.
6. **Enter it** in "How hot is your car?" (docs/HOT.md).

## Share
"Share" sits next to "Save picture". `public/share-picture.js` draws one 1080 x 1920 JPEG on the device: before and after, the
car, the mods and moddiy.co.uk. Tall photos go side by side, wide ones are stacked.
- **Plates.** Both pictures are searched again before they are drawn, the panel asks "Can you still read a number plate?", and
  "Cover a plate" lets people drag a box over one. A car name with a plate, email or phone number in it is written as "My car".
- **Where it goes.** The phone's share menu with the picture and the link. Where a browser cannot share files, it downloads.
- **The link** is `/garage?mods=...&ref=share`: the mods and nothing else. Not the car, never the photo.
- Lowering is left off the picture, because the AI cannot show it. It stays in the link.

Mods with `studio: false` (boot spoiler, exhaust tips, stripes, arches, grille, mirrors, roof bars) show on photos only.

## What it costs
About 4 US cents a photo picture and 7 cents a studio render (Vercel AI Gateway, December 2026).

| Who | Pictures a day |
|---|---|
| No account | 3 |
| Logged in | 15 |
| Whole site | 60, or `PREVIEW_DAILY_MAX` (0 stops them) |

A second try costs about 7 cents more. It counts against the whole site, not against the visitor.

Counted just before the paid call in `chargePreview` (`server.mjs`), in Supabase when it is set up. A picture that fails
still counts.

## Handed over in this browser tab (sessionStorage)
| Key | From, to | Holds |
|---|---|---|
| `moddiy_ask` | home, garage | what was typed |
| `moddiy:garage-draft` | garage, garage | photo, last three pictures and mods, for a login |
| `moddiy:entry` | garage, hot | the picture, car and mods |
| `moddiy:garage` | studio, garage | car, mods, colours, finishes |
