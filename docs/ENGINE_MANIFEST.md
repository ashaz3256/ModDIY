# Engine manifest (one per car)

A manifest is a JSON file that tells the engine how one car model is put together. The engine has no code for any
particular car: it reads the manifest, finds the parts it names, and every mod then works on those parts by role.
Adding a car means adding a model file and a manifest. `docs/BUILD_SCHEMA.md` describes a user's build; this file
describes the base car a build is applied to.

Files: `public/models/<file>.glb` and `public/models/manifests/<id>.json`. `public/models/cars.json` lists the cars
(`id`, `name`, `file`, `manifest`, `hidden`, `credit`).

## What the three hand-written cars taught us

The format has to cover everything `modelCar` (Golf), `simpleCar` (M5) and `f20Car` (F20) did before step 4:

| Need | Golf | M5 | F20 |
| --- | --- | --- | --- |
| Model size and facing | metres, nose +z | metres, nose +x | 1/100 size, nose +z |
| Materials | all replaced by our own, by material name | kept, mods override and restore | kept, mods override and restore |
| Paint, rims, calipers | material names | mesh names | material names |
| Roof | own material name | cut from the carbon mesh by position | cut from the body by position and slope |
| Rear glass | own material name | cut from the one glass mesh | own piece (by parent name) |
| Wheels | four named hubs | one mesh for all four, cut in four | one mesh for all four, cut in four |
| Splitter and skirts | blades generated from the body outline | the model's own carbon kit, cut in three | blades generated from the body outline |
| Spoiler | the model's own part, shown or hidden | the model's own part | none |
| Seats | material name | mesh names | separate shells inside one cabin mesh |

So a manifest needs three things beyond plain name matching: a **frame** (size and facing), **cuts** (carving a part
out of a shared mesh), and a choice per bolt-on part between **generated** and **the model's own**.

## Car space

Every position in a manifest is in car space: metres, `y` up, the nose towards `+z`, the car's left towards `+x`.
The origin is wherever the model file put it (the F20's is near its nose, the other two are mid-car), so numbers are
read off the model with `scripts/prepare-model.mjs`, not guessed. `frame` says how to get from the model file to
car space.

## Format

The real manifests are in `public/models/manifests/`, one per car, named by the car's `id`. `cars.json` points at
them. This is the Golf's, shortened:

```json
{
  "schema": 1,
  "id": "vw-golf-mk6",
  "name": "VW Golf Mk6",
  "file": "golf.glb",
  "credit": "3D model: ...",
  "notes": "Anything a person editing this should know.",

  "frame": { "scale": 1, "forward": "+z" },
  "cleanup": { "hide": [{ "material": "^(GlassInt|stickers)$" }] },

  "look": "restyle",
  "palette": {
    "paint": { "color": "#b4b8bd", "metalness": 0.7, "roughness": 0.3, "clearcoat": 1 },
    "roof": { "like": "paint" },
    "rims": { "color": "#2b2d31", "metalness": 0.45, "roughness": 0.35 },
    "dark": { "color": "#101114", "roughness": 0.7 }
  },
  "materials": [
    { "match": { "name": "Rim_a_" }, "use": "rims" },
    { "match": { "material": "^Paint_roof$" }, "use": "roof" },
    { "match": { "material": "^Paint" }, "use": "paint" }
  ],
  "fallback": "dark",

  "roles": {
    "paint": [{ "palette": "paint" }],
    "roof": [{ "palette": "roof" }],
    "rims": [{ "palette": "rims" }],
    "spoiler": [{ "node": "^spoiler$" }],
    "badges": [{ "node": "^ext_chrome$", "where": { "maxAbsX": 0.13 }, "dropRest": true, "palette": "badge" }]
  },

  "wheels": {
    "layout": "hubs",
    "hubs": { "FL": "WHEEL_LF", "FR": "WHEEL_RF", "RL": "WHEEL_LR", "RR": "WHEEL_RR" },
    "options": [
      { "id": "stock", "label": "As modelled" },
      { "id": "golf-5-spoke", "label": "5 spoke", "file": "golf-wheel.glb" }
    ],
    "default": "golf-5-spoke"
  },

  "ride": { "standardMm": 0, "loweredMm": -20, "minMm": -20, "maxMm": 40, "fixed": [{ "node": "^(WHEEL|DISC)_" }, { "material": "^Material_337$" }] },

  "attach": {
    "splitter": { "kind": "generated" },
    "skirts": { "kind": "generated" },
    "spoiler": { "kind": "own", "role": "spoiler" },
    "diffuser": { "kind": "none" }
  },

  "variants": { "frontBumper": [{ "id": "standard", "label": "Standard" }] },

  "lights": {
    "headlamps": { "x": 0.58, "y": 0.5, "z": 1.93 },
    "cabin": [0, 1.12, -0.1],
    "ambient": [[-0.42, 0.32, 0.75], [0.42, 0.32, 0.75]],
    "glow": [
      { "role": "headlights", "when": ["lit", "led"], "on": { "emissiveIntensity": 2.5 }, "off": { "emissiveIntensity": 0 } }
    ]
  },

  "cameras": {
    "driver": { "eye": [-0.36, 1.05, -0.16], "look": [-0.2, 0.84, 0.9] },
    "backSeat": { "eye": [0, 1.04, -1.0], "look": [0, 0.8, 0.9] }
  },

  "mods": {
    "outside": ["wrap", "wheels", "calipers", "roof", "splitter", "skirts", "spoiler", "tint", "trim", "lights", "stance"],
    "inside": ["seats", "stitch", "ambient", "dash"],
    "hide": [],
    "labels": {}
  },

  "tuning": { "wrap": { "roughness": 0.3 }, "blades": { "from": [{ "material": "^Paint$" }], "below": 0.24 } }
}
```

## Fields

### `frame`
- `scale`: multiply model units by this to get metres (`100` for the F20 file).
- `forward`: which model axis the nose points along: `"+z"`, `"-z"`, `"+x"` or `"-x"`.

### `cleanup`
Runs once after loading. `remove` deletes stray pieces that upset the car's measured size. `hide` switches pieces off
(maker badges, stickers, a second layer of glass). `noTransmission` turns off glass transmission, which is slow and
shows the floor mirror wrongly.

### `look`, `palette` and `materials`
- `"own"`: keep the model's own materials. A mod changes a role's colour or finish, and "Stock" restores the saved
  original, texture included. `materials` rules may correct a material with `set`.
- `"restyle"`: every material in the model is replaced with one of ours. `palette` names our materials (`like` makes
  a copy of another entry). `materials` is an ordered list of rules, first match wins, each saying which palette
  entry to `use`; anything unmatched gets the `fallback` entry.

`set` takes `color`, `metalness`, `roughness`, `clearcoat`, `clearcoatRoughness`, `opacity`, `transparent`,
`emissive` (a colour, or `"color"` for the material's own colour) and `emissiveIntensity`. Nothing else.

### Selectors
A selector picks meshes. All given keys must match; values are regular expressions.
- `material`: the material's name, as the model file has it.
- `mesh`: the mesh's name, or its parent's (the loader renames a mesh that shares its parent's name).
- `name`: the mesh's name only. `parent`: the parent's name only.
- `node`: any named node; everything under it is included.
- `not`: a selector to exclude.

### Cuts: `where`
A selector may add `where` to take only part of a mesh. The engine splits the mesh's triangles into groups and
gives the chosen group its own material, so it can be coloured or hidden on its own. Several roles may cut the same
mesh; the role listed first gets first pick of each triangle. Tests are in car space:

```json
{ "mesh": "_EXT_CARBON_0$", "where": { "minY": 1.3, "maxAbsX": 0.85 }, "like": "paint" }
{ "material": "^iBody1$", "where": { "minY": 1.3, "minZ": -3.02, "normalUp": 0.55 } }
{ "node": "^ext_chrome$", "where": { "maxAbsX": 0.13 }, "dropRest": true, "palette": "badge" }
{ "material": "^iInterior", "where": { "islands": { "minVerts": 100, "maxVerts": 2000, "centreZ": [-2.8, -1.3], "maxY": 1.25 } },
  "set": { "color": "#17181b", "roughness": 0.5 } }
```

- `minX maxX minY maxY minZ maxZ maxAbsX`: every corner of the triangle must pass.
- `centreX centreY centreZ`: `[from, to]` range for the triangle's centre; `null` leaves a side open.
- `normalUp`: the triangle faces up or down at least this much (0 to 1). Picks a roof skin and not the pillars.
- `islands`: works on connected pieces of the mesh, not single triangles: a piece is taken when its vertex count
  and bounding box pass. This is how seats are found inside a one-piece cabin.
- `dropRest`: delete the triangles that were not chosen (the Golf's model lettering).

The cut part starts as a copy of the mesh's material. `like` starts it as a copy of another role's material without
its texture (the M5's roof starts as paint, not carbon), `palette` gives it a palette entry, `set` then adjusts it.

Cuts are the least portable part of a manifest. `scripts/prepare-model.mjs` prints each mesh's bounding box so the
numbers can be read off, the engine warns in the console when a cut takes nothing, and the screenshot test shows
whether a cut landed.

### `roles`
Each role is a list of selectors (or, in a restyle car, `{ "palette": "name" }` for "everything painted with that
palette entry"). A role that is missing means the car does not have that part, and a mod that needs it does nothing.
In an `own` car each role gets its own copy of the materials it selects, so recolouring it cannot leak onto other
parts; a mesh belongs to the first role that selects it.

| Role | Used by |
| --- | --- |
| `paint` | wraps, the customer's colour from /scan |
| `roof` | black roof; follows the paint otherwise |
| `glassRear` | rear tint |
| `rims`, `calipers` | wheel colour (and the customer's wheel colour from /scan), caliper colour |
| `trim` | chrome delete |
| `seats`, `stitching`, `dashTrim` | interior mods |
| any name | `lights.glow` and `attach` refer to roles by name (`headlights`, `taillights`, `spoiler`, `kitLip`...) |

### `wheels`
- `layout: "hubs"`: four named nodes, one per wheel. `layout: "merged"`: all four wheels are one mesh per finish;
  `merged.tyres` selects the tyre mesh, or several tyre pieces (one per wheel or per side), used together to find the four wheel centres and `merged.spin` everything that
  turns. The engine cuts each into four and hangs each quarter on a pivot at its wheel centre.
- Wheel centres and size are measured from the hubs or the tyre mesh, not written down.
- `options`: wheel designs for this car. `stock` is whatever is in the model file. An option with `file` is a
  single wheel model, scaled to the stock wheel's diameter and fitted to each hub (turned round on the right side).
  Only `hubs` cars can take one today.
  An option with no `file` (other than `stock`) is a factory wheel the scan can name but the engine has no model of
  yet; a build naming it is skipped with that reason. Optional fields: `size` (e.g. `7Jx17 ET54`), `description`,
  `source` (list of links), `confirmed` (`true`, `false` or `"partial"`) and `looksLike`: a shared design id from
  `public/engine/wheel-designs.js`. With `looksLike`, a build naming the wheel gets that design drawn in its place,
  and the skipped list still says the real wheel has no model.
- `default`: the option fitted when the car loads.

Every car with `wheels` also gets the shared catalogue (`public/engine/wheel-designs.js`): designs drawn by code at
the place and size the engine measures from the car's own wheels (the four hubs, or the four corners of a merged
tyre piece). Nothing needs adding to the manifest for them.

### `ride`
`fixed` selects what stays on the ground (tyres, rims, discs, calipers); everything else moves, and the wheels never do.
- `loweredMm`: what the "Lowered" mod applies. Zero or negative, and not below `minMm`.
- `minMm`: the lowest the body may sit (negative). This is measured, not chosen: it is the lowest ride height at which
  no tyre cuts into a body panel, with the fitted wheel and every catalogue design. `node scripts/measure-ride.mjs
  <car id>` prints it, and `test/engine-ride.test.mjs` fails if a manifest claims more than its model can do.
- `maxMm`: the highest it may sit (positive). Without `minMm` or `maxMm` the engine uses -80 and +40.
- `standardMm`: 0, how the model file sits. Offsets are relative to it.

Both `rideOffsetMm` in a build and the "Lowered" mod are held inside `minMm` to `maxMm`. A skinned piece (one drawn
from bones, like a gear lever gaiter) is moved by its bones, so it goes with the body like everything else.

### `attach`
One entry each for `splitter`, `skirts`, `spoiler`, `diffuser`:
- `kind: "generated"` (splitter and skirts only): the engine cuts a blade to the car's own outline, low down ahead
  of the front wheels or along the sills. `tuning.blades` says which pieces give the outline (`from`, a list of
  selectors) and how far above the ground to look (`below`, metres).
- `kind: "own"`: the model already has the part. `role` names it and the mod shows or hides it.
- `kind: "none"`: not available on this car. Leave the mod out of `mods` too.

### `variants`
`frontBumper` lists the bumper styles. `standard` is the model as loaded. None of the three cars has an alternative
bumper model yet, so each lists only `standard`; see "Needs the owner" in `docs/STATUS.md`.

### `lights` and `cameras`
`headlamps` (the left lamp; the right is mirrored), `cabin` lamp, `ambient` LEDs and the two seat cameras are
positions in car space. `glow` lists the parts that light up: `when` is `"lit"` (the Lights on button) and/or
`"led"` (the LED headlights mod); `on` and `off` are `set` blocks, `off: "restore"` puts the model's own glow back,
`init` runs once at load, and `"emissiveMap": "map"` in `on` makes the part glow through its own texture.

### `mods`
Which mod categories the studio offers for this car, outside and inside. `hide` removes single options, `labels`
renames one (`"spoiler": ["Boot spoiler", "Carbon lip"]`).

Every category works on one named thing in the manifest, never on a particular car. A manifest that offers a category
without that thing is refused when it loads, with a message naming what is missing.

| Category | Needs |
| --- | --- |
| `wrap` | role `paint` |
| `roof` | role `roof` |
| `wheels` | role `rims` |
| `calipers` | role `calipers` |
| `trim` | role `trim` |
| `tint` | role `glassRear` |
| `lights` | role `headlights` (and usually a `lights.glow` entry with `"when": ["led"]`) |
| `seats`, `stitch`, `dash` | roles `seats`, `stitching`, `dashTrim` |
| `splitter`, `skirts`, `spoiler`, `rear` | `attach.splitter`, `attach.skirts`, `attach.spoiler`, `attach.diffuser`, not `"none"` |
| `stance` | `ride.loweredMm` |
| `ambient` | `lights.ambient` |
| `front` | `attach.bumper`, which no model has yet, so no manifest can offer it |

The table lives in code as `needs` on each entry of `CATS` in `public/engine/mods.js`.

### `tuning`
The engine has one set of finishes for every car (how glossy a wrap is, how dark the tint is; `TUNING` in
`public/engine/manifest.js`). A manifest overrides single numbers here when its model needs it: the Golf's paint is
a little rougher, the M5's "black roof" brings back its own carbon (`"black": "original"`), the F20's tint keeps the
glass colour. `{ "replace": true }` drops the defaults for one finish so a recolour changes the colour only.
`wipeFrom` is the colour a textured body wipes from. Keep this short: every entry is a way cars differ.

## Rules
- Unknown top-level keys are an error, so a typo is caught when the manifest is loaded, not on screen.
- A selector that matches nothing is listed by `node scripts/prepare-model.mjs --check <manifest>` (which exits 1)
  and warned about by the engine in the browser console. Step-by-step use is in `docs/ADD_A_CAR.md`.
- A manifest never contains code or expressions. If a car needs something the format cannot say, the format grows
  here first, with the reason written under "Changes".

## Where the ideas came from
- three.js `webgl_materials_car` example (MIT): parts are found by name and given a few shared materials (body,
  details, glass), and the four wheels are collected into a list so they can be turned together. We do the same,
  with the names moved out of the code into the manifest. No code copied.
- `theshanergy/4x4builder`: the repository was not reachable on GitHub when this was written (2026-12-07). The only
  copy found (`torchesburn/4x4builder`, last pushed 2021) has no licence file, so its code was not read or used.
  From its file list alone: vehicles are described in one data file (`vehicleConfigs.js`), separate from the
  components that draw them, which is the same split as manifest and engine here.

## Changes
- 2026-12-07 (step 4, writing the loader and the three real manifests):
  - Car space origin is the model's own, not "under the middle of the car". The F20 file's origin is near its nose
    and moving it would have changed every existing position for no gain.
  - `palette`, `use` and `fallback` replace inline `set` and `fallbackMaterial` in restyle cars: the Golf has 35
    materials and several are shared between rules and roles, so they need names.
  - Roles in a restyle car point at palette entries. Selecting by model material again would repeat the rules.
  - `attach.*.role` replaces `parts`, and `from`/`at` are gone: the outline source moved to `tuning.blades`, and no
    code reads an attachment point yet. It comes back when a part model needs placing (backlog).
  - `wheels.positions`, `radius` and `spinAxis` are gone: the engine measures them, and wheels turn about the car's
    side-to-side axis on every car.
  - Added `lights.glow`, `tuning`, `notes`, the `name` selector, `centreY`, `like`, and several roles cutting one mesh.
- 2026-12-07 (step 5): a manifest is now refused if it offers a mod category without the role, attached part, ride
  height or lamp that category works on. Before, the mod would have been shown and done nothing.
- 2026-12-08 (ride height): `ride.minMm` and `ride.maxMm` are now enforced by the engine, for a build's offset and for
  "Lowered", and `minMm` must be the measured arch limit. Before, they were written down but never read, and every
  car went to -80. `loweredMm` may not be below `minMm`. The Golf's calipers were added to `ride.fixed`.

## Bolt-on parts and modelled wheels (2026-12-15)

- `attach.spoiler.bolts`: spoilers that are their own model file. `{"wing": {"file": "parts/wing-spoiler.glb", "at":
  [x, y, z], "scale": 0.82, "turn": 0}}`. The key is the `bolt` flag of a catalogue option (`ENGINE.flags` in
  `public/engine/mods.js`, today only `wing`). `at` is in car space: metres, nose towards +z, the car's left towards
  +x, the ground at 0. The part's own origin is where it bolts on and it faces +z. It rides with the body. An option
  with a `bolt` flag is left off the menu of any car whose manifest has no place for it.
- Wheel designs in `public/engine/wheel-designs.js` may have `model`, a file under `/models/`. The code-drawn wheel
  goes on first and the model replaces it when loaded, scaled to the car's own wheel. In the file, materials named
  `rim` and `tyre` take the car's wheel colour and tyre; any others keep their own look.
- `wheels.merged.tyres` may select several meshes (the Fiesta has one tyre mesh per wheel). They are measured together
  to find the four wheel centres; before, only the first one was used and a car with split tyres failed to load.
- `viewOnly: true` allows an empty `mods.outside`: a car from the car library (`docs/CAR_LIBRARY.md`) whose parts could not
  be told apart can be looked at but not changed. Every other manifest must still offer at least one mod.
