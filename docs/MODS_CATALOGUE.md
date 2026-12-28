# Mods catalogue

One JSON file, `data/mods-catalogue.json`, as the source of truth for what a "mod" is: its key, label, zone, legal
note, the words the parts finder searches for, and the text the AI render uses. Loader and checks: `lib/mods.mjs`.
Tests: `test/mods.test.mjs`.

## The problem

The same list lives in three places, written by hand, and can drift:

| Place | Holds | Used for |
|-------|-------|----------|
| `public/studio.html` `CATS` | id, label, zone, legal note, options (key, label, note, swatch) | the studio's tabs and option cards |
| `lib/studio/preview.js` `MODS` | key, side, prompt text | the AI render endpoint (`/api/preview`) |
| the finder | free text typed or passed in, such as "Gloss black roof spoiler" | parts search |

Today, for example, `carplay_screen` exists only in the render prompts, and the seat, stitching and dash options exist
only in the studio (they are 3D models and need no render prompt). Nothing links the studio's "Roof spoiler" to the
finder's search words.

## The file

```json
{
  "version": 1,
  "categories": [
    {
      "id": "tint", "label": "Tint",
      "zone": { "class": "z-amb", "label": "Fitter" },
      "legal": "UK law: front side windows must let 70% of light through ...",
      "live": false, "any": false,
      "options": [
        {
          "key": "tint_rear", "label": "Rear tint", "note": "Rear glass only", "swatch": "#222",
          "finderPhrase": "rear window tint film",
          "preview": { "side": "ext", "text": "Add dark tint to the rear side windows ..." }
        }
      ]
    }
  ]
}
```

- `zone` is the fitting-complexity chip (`Fitter`, `Pro job`, `Advanced`, `DIY`) and its CSS class.
- `legal` is optional and is the note the studio already shows (`law` in `CATS`).
- `studio: false` keeps a category out of the 3D studio. Those with a `preview` still show on photos (docs/PHOTO_PREVIEW.md).
- `live` and `any` carry the studio's existing flags (live 3D model tabs, "any car" tabs).
- `finderPhrase` is new: at least two words, the plain description the finder is given for this option.
- `preview` is optional (some options have no render prompt). Prompts describe the type of mod, never a brand, and the
  validator rejects common brand names.
- A category with `"studio": false` (currently `screen`) is not shown in the studio but its prompts stay available.

The file was generated once from the two existing lists, so it reproduces them exactly. `test/mods.test.mjs` asserts
that: `studioCategories(data)` deep-equals `CATS`, and `previewPrompts(data)` deep-equals `MODS`. **If someone adds or
edits a mod in `studio.html` or `preview.js` without editing the JSON, that test fails and says which side drifted.**
Until the engine session switches over, edit all places; after, edit only the JSON.

## What the loader gives each reader

| Function | Returns | For |
|----------|---------|-----|
| `readModsCatalogue()` | the parsed file (cached) | everyone |
| `validateModsCatalogue(data)` | list of problems, empty if sound | tests, a deploy check |
| `studioCategories(data)` | the `CATS` array without engine-only fields | tests (the engine builds its own with `menuFrom` in `public/engine/mods.js`) |
| `previewPrompts(data)` | the `MODS` object | `lib/studio/preview.js` |
| `finderMods(data, keys)` | `{ mods: [{mod, key}], unknown }` for `buildUrl` | studio to finder handoff |
| `legalNotes(data, keys)` | the legal notes for the categories of the chosen keys | finder or build sheet |
| `optionByKey`, `allOptions` | lookups | anywhere |

## Changes for the engine session (`studio.html` and `lib/studio/` belong to them)

1. **Done (2026-12-08).** `lib/studio/preview.js` builds `MODS` with
   `previewPrompts(await readModsCatalogue())` and holds no prompt text. `allModKeys()` in `lib/scan/catalogue.mjs`,
   which used to read that list out of the file's text, reads the catalogue instead.
2. **Done (2026-12-08, branch `auto/engine`).** The engine reads the file: `public/engine/mods.js` no longer holds a
   list. In the browser it fetches `GET /api/mods-catalogue` (a new read-only route in `server.mjs` that serves the
   file, cached for five minutes); in Node, for tests and scripts, it reads the file directly. `menuFrom()` there
   does the same mapping as `studioCategories` and adds the engine-only fields from a small map in the same file
   (`ENGINE`: what part each category needs, which categories take a paint finish, per-option flags). There is no
   hard-coded fallback list, because a second copy is what this was to remove: if the data cannot be fetched the
   page says "The studio could not start" and offers a reload. A studio category with no `needs` in the engine map
   is left out of the menu with a console warning, and `test/mods.test.mjs` fails on it first. What was proposed:
   `public/studio.html` runs in the browser, so it cannot import the Node loader. Two options, in order of effort:
   - Serve the file: copy or symlink `data/mods-catalogue.json` into `public/` at build time (or add a tiny
     `GET /api/mods` route), fetch it at start-up as `guides.json` already is, and build `CATS` with the same mapping
     that `studioCategories` uses (it is eight lines). Keep a hard-coded fallback for offline use.
   - Or leave `CATS` as it is and rely on the drift test.
3. **Done (2026-12-08).** "Find all parts" in the studio sends each pick's `finderPhrase` ("Gloss black" on the
   wheels tab goes to the finder as "gloss black alloy wheels"). `public/engine/mods.js` exports them as
   `FINDER_PHRASES`. A colour the customer mixed themselves has no phrase and is still named from its tab.

## Decisions

- Kept `key` values exactly as they are today, because they are in saved links and the render endpoint's allow-list.
- Finder phrases were written by hand and are plain UK retail wording ("rear window tint film", "lowering springs").
  They are suggestions; change them in the JSON and the finder picks them up.
- The finder itself does not yet read the catalogue: `searchQueries` in `lib/discovery.mjs` still derives synonyms from
  the free text. Moving those synonyms into the catalogue (a `synonyms` field per category) is the natural next step.
