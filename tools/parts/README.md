# 3D parts

`make_parts.py` draws the parts in `public/models/parts/` with Blender, run by script. Nothing is modelled by hand,
so a change to a part is a change to the script.

Run it with Blender's Python module (`pip install bpy` into a Python 3.11 environment of its own, not into the repo):

    python tools/parts/make_parts.py public/models/parts

or with a normal Blender install:

    blender --background --python tools/parts/make_parts.py -- public/models/parts

It writes one `.glb` per part and `parts.json`, the list the `/parts` page reads.

Rules the files follow: metres, y up. A wheel's axle is x and its outer face looks towards +x, the same as the
studio's wheels. Body parts point forward along +z with the origin at the place they bolt on. Material names are
`rim`, `tyre`, `carbon`, `chrome`, `plastic`, `steel`; the viewer recolours `rim` for the wheel finishes.

Blender is GPL. It is used as a tool only and none of it ships; see `THIRD_PARTY.md`.
