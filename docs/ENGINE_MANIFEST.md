# Engine manifest (one per car)

A manifest is a JSON file that tells the engine how one car model is put together. The engine has no code for any
particular car: it reads the manifest, finds the parts it names, and every mod then works on those parts by role.
Adding a car means adding a model file and a manifest. `docs/BUILD_SCHEMA.md` describes a user's build; this file
describes the base car a build is applied to.

Files: `public/models/<file>.glb` and `public/models/manifests/<id>.json`. `public/models/cars.json` lists the cars
(`id`, `name`, `file`, `manifest`, `hidden`, `credit`).

## What the three hand-written cars taught us

The format has to cover everything `modelCar` (Golf), `simpleCar` (M5) and `f20Car` (F20) do today:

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

Every position in a manifest is in car space: metres, `y` up, the nose towards `+z`, the car's left towards `+x`,
origin on the ground under the middle of the car. `frame` says how to get from the model file to car space.

## Format

The numbers in this example are for illustration; step 4 writes the real manifests for the three cars.

```json
{
  "schema": 1,
  "id": "vw-golf-mk6",
  "name": "VW Golf Mk6",
  "file": "golf.glb",
  "credit": "3D model: ...",

  "frame": { "scale": 1, "forward": "+z" },

  "cleanup": {
    "remove": [{ "mesh": "gauge_emissive" }],
    "hide": [{ "material": "^(GlassInt|stickers)$" }],
    "noTransmission": false
  },

  "look": "restyle",
  "materials": [
    { "match": { "material": "^carpet$" }, "set": { "color": "#0b0b0c", "roughness": 1 } }
  ],
  "fallbackMaterial": { "color": "#101114", "roughness": 0.7 },

  "roles": {
    "paint":       [{ "material": "^Paint" }],
    "roof":        [{ "material": "^Paint_roof$" }],
    "glassFront":  [{ "material": "^GlassMtl$" }],
    "glassRear":   [{ "material": "^GlassDarkMtl$" }],
    "rims":        [{ "mesh": "Rim_a_" }, { "material": "^wheel_badge_black$" }],
    "tyres":       [{ "material": "^(EXT_Tyre|Tire)$" }],
    "calipers":    [{ "material": "^Material_337$" }],
    "trim":        [{ "material": "^(chrome_ext|window_borders)$" }],
    "headlights":  [{ "material": "^(angeleye|light_led)$" }],
    "headlightLens": [{ "mesh": "headlight", "material": "^GlassMtl$" }],
    "taillights":  [{ "material": "chrome_lights_red|reflector_tail" }],
    "bumperFront": [],
    "bumperRear":  [],
    "seats":       [{ "material": "^seate_leather$" }],
    "stitching":   [{ "material": "^stitches" }],
    "dashTrim":    [{ "material": "^piano_black$" }]
  },

  "wheels": {
    "layout": "hubs",
    "hubs": { "FL": "WHEEL_LF", "FR": "WHEEL_RF", "RL": "WHEEL_LR", "RR": "WHEEL_RR" },
    "spinAxis": "x",
    "positions": { "FL": [0.77, 0.32, 1.29], "FR": [-0.77, 0.32, 1.29], "RL": [0.77, 0.32, -1.29], "RR": [-0.77, 0.32, -1.29] },
    "radius": 0.32,
    "options": [
      { "id": "stock", "label": "Standard" },
      { "id": "golf-5-spoke", "label": "5 spoke", "file": "golf-wheel.glb" }
    ],
    "default": "golf-5-spoke"
  },

  "ride": {
    "standardMm": 0,
    "minMm": -60, "maxMm": 20,
    "loweredMm": -45,
    "fixed": [{ "node": "^(WHEEL|DISC)_" }]
  },

  "attach": {
    "splitter": { "kind": "generated", "from": "paint", "at": { "y": 0.24, "z": 2.05 } },
    "skirts":   { "kind": "generated", "from": "paint", "at": { "y": 0.2, "x": 0.9 } },
    "spoiler":  { "kind": "own", "parts": [{ "node": "^spoiler$" }], "at": { "y": 1.42, "z": -1.7 } },
    "diffuser": { "kind": "none", "at": { "y": 0.3, "z": -2.05 } }
  },

  "variants": {
    "frontBumper": [{ "id": "standard", "label": "Standard" }]
  },

  "lights": {
    "headlamps": { "x": 0.58, "y": 0.5, "z": 1.93 },
    "cabin": [0, 1.12, -0.1],
    "ambient": [[-0.42, 0.32, 0.75], [0.42, 0.32, 0.75], [-0.7, 0.55, 0.1], [0.7, 0.55, 0.1], [0, 0.3, -0.5]]
  },

  "cameras": {
    "driver":   { "eye": [-0.36, 1.05, -0.16], "look": [-0.2, 0.84, 0.9] },
    "backSeat": { "eye": [0, 1.04, -1.0], "look": [0, 0.8, 0.9] }
  },

  "mods": {
    "outside": ["wrap", "wheels", "calipers", "roof", "splitter", "skirts", "spoiler", "tint", "trim", "lights", "stance"],
    "inside": ["seats", "stitch", "ambient", "dash"],
    "hide": [],
    "labels": {}
  }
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

### `look` and `materials`
- `"own"`: keep the model's own materials. A mod changes a role's colour or finish, and "Stock" restores the saved
  original, texture included.
- `"restyle"`: the model's materials are replaced with ours. `materials` is an ordered list of rules, first match
  wins; anything unmatched gets `fallbackMaterial`. Role materials are made before these rules run, so a role always
  beats a rule.

`set` takes `color`, `metalness`, `roughness`, `clearcoat`, `clearcoatRoughness`, `opacity`, `emissive`,
`emissiveIntensity`. Nothing else.

### Selectors
A selector picks meshes. All given keys must match; values are regular expressions.
- `material`: the material's name.
- `mesh`: the mesh's name, or its parent's (the loader renames a mesh that shares its parent's name).
- `parent`: the parent's name only.
- `node`: any named node; everything under it is included.
- `not`: a selector to exclude.

### Cuts: `where`
A selector may add `where` to take only part of a mesh. The engine splits the mesh's triangles into two groups and
gives the chosen group its own material, so it can be coloured or hidden on its own. Tests are in car space:

```json
{ "mesh": "_EXT_CARBON_0$", "where": { "minY": 1.3, "maxAbsX": 0.85 } }
{ "material": "^iBody1$", "where": { "minY": 1.3, "minZ": -1.2, "normalUp": 0.55 } }
{ "node": "^ext_chrome$", "where": { "maxAbsX": 0.13 }, "dropRest": true }
{ "material": "^iInterior", "where": { "islands": { "minVerts": 100, "maxVerts": 2000, "centreZ": [-0.6, 0.9], "maxY": 1.25 } } }
```

- `minX maxX minY maxY minZ maxZ maxAbsX`: every corner of the triangle must pass.
- `centreX centreZ`: `[from, to]` range for the triangle's centre.
- `normalUp`: the triangle faces up or down at least this much (0 to 1). Picks a roof skin and not the pillars.
- `islands`: works on connected pieces of the mesh, not single triangles: a piece is taken when its vertex count
  and bounding box pass. This is how seats are found inside a one-piece cabin.
- `dropRest`: delete the triangles that were not chosen (the Golf's model lettering).

Cuts are the least portable part of a manifest. `scripts/prepare-model.mjs` (step 8) prints each mesh's bounding box
so the numbers can be read off, and the screenshot test shows whether a cut landed.

### `roles`
Each role is a list of selectors. A role that is missing or empty means the car does not have that part, and any
mod or build field that needs it is skipped and reported.

| Role | Used by |
| --- | --- |
| `paint` | wraps, `paint.hex`, `paint.finish`; also the outline that generated blades are cut from |
| `roof` | black roof; follows the paint otherwise |
| `glassFront`, `glassRear` | rear tint only ever touches `glassRear` |
| `rims`, `tyres`, `calipers`, `discs` | wheel colour, caliper colour |
| `trim` | chrome delete |
| `headlights`, `headlightLens`, `headlightBowl`, `taillights`, `taillightLens` | LED headlights, lights on |
| `bumperFront`, `bumperRear` | bumper variants, diffuser |
| `seats`, `stitching`, `dashTrim` | interior mods |
| `badges` | blacked out or removed in `cleanup` |

### `wheels`
- `layout: "hubs"`: four named nodes, one per wheel. `layout: "merged"`: all four wheels are one mesh per finish;
  `merged` lists the selectors (`tyres`, `rims`) and the engine cuts each into four and hangs each quarter on a
  pivot at its wheel centre.
- `positions`: wheel centres in car space, and `radius`. Used to fit a different wheel, to turn the wheels, to keep
  them on the ground when the ride height changes, and for the `wheel` snapshot view. If left out the engine
  measures them from the hubs or the tyre mesh; `prepare-model.mjs` writes the measured values in.
- `options`: wheel designs for this car. `stock` is whatever is in the model file. An option with `file` is a
  single wheel model, scaled to the stock wheel's diameter and placed at each position (mirrored on the right).
  `wheels.style` in a build is one of these ids.
- `default`: the option fitted when the car loads.

### `ride`
`rideOffsetMm` in a build is relative to `standardMm` (0 is how the model file sits). `fixed` selects what stays on
the ground (wheels, discs, calipers); everything else moves. `loweredMm` is what the "Lowered" mod applies. Values
outside `minMm` to `maxMm` are clamped and reported.

### `attach`
One entry each for `splitter`, `skirts`, `spoiler`, `diffuser`:
- `kind: "generated"`: the engine cuts a blade to the outline of the `from` role, low down at the nose or along the
  sills, as it does today. `at` is the attachment point: where the part meets the car.
- `kind: "own"`: the model already has the part. `parts` selects it (cuts allowed) and the mod shows or hides it.
- `kind: "none"`: not available on this car. The mod is hidden and a build that asks for it gets it back as skipped.

`at` is always given, even for `none`, so a part model added later has somewhere to go.

### `variants`
`frontBumper` (and later `rearBumper`) list the bumper styles. `standard` is the model as loaded. Any other variant
names `show` and `hide` selectors, or a `file` that replaces the `bumperFront` role. None of the three cars has an
alternative bumper model yet, so each lists only `standard` and a build asking for `gti` or `r` is reported as
skipped.

### `lights` and `cameras`
Positions for the headlight beams and glow, the cabin lamp, the ambient LEDs, and the two seat cameras. All in car
space.

### `mods`
Which mod categories the studio offers for this car, outside and inside. `hide` removes single options, `labels`
renames one (`"spoiler": ["Boot spoiler", "Carbon lip"]`). A category is only offered when the roles it needs exist;
this list can narrow that but cannot add a mod the car has no parts for.

## Rules
- Unknown top-level keys are an error, so a typo is caught when the manifest is loaded, not on screen.
- A selector that matches nothing is a warning listed by `prepare-model.mjs` and by the engine in the console.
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
(none yet)
