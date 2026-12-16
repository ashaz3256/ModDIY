"""Builds ModDIY's own 3D parts with Blender and writes them as .glb files plus parts.json.

Run with Blender's Python (Blender 4.2 or newer, or the `bpy` module):
    blender --background --python tools/parts/make_parts.py -- public/models/parts
    python tools/parts/make_parts.py public/models/parts          (with `pip install bpy`)

Every part is drawn from numbers in this file, so nothing here is copied from a maker's design.
Rules every part follows, so the app can place it without guessing:
  - metres, real size;
  - glTF axes: y up. A wheel lies on its axle: the axle is x and +x is the face seen from outside the car;
    body parts point forwards along +z, like the cars;
  - the origin is where the part bolts on (wheel: centre of the hub; spoiler: middle of its feet; roof box: under
    its middle; exhaust tip: centre of the pipe end it slides over; splitter: middle of its rear edge);
  - materials are named for what they are: rim, tyre, carbon, chrome, plastic, steel.
"""
import json, math, os, sys
import bpy, bmesh

OUT = (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:] or ['public/models/parts'])[0]
os.makedirs(OUT, exist_ok=True)
TAU = math.tau

# ---------- materials ----------
LOOKS = {
    'rim': dict(color=(0.72, 0.74, 0.77), metallic=1.0, roughness=0.28),
    'tyre': dict(color=(0.025, 0.025, 0.028), metallic=0.0, roughness=0.85),
    'carbon': dict(color=(0.055, 0.058, 0.065), metallic=0.35, roughness=0.3),
    'chrome': dict(color=(0.9, 0.91, 0.93), metallic=1.0, roughness=0.08),
    'plastic': dict(color=(0.075, 0.075, 0.08), metallic=0.0, roughness=0.55),
    'steel': dict(color=(0.45, 0.46, 0.48), metallic=1.0, roughness=0.4),
}
def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; look = LOOKS[name]
    b.inputs['Base Color'].default_value = (*look['color'], 1)
    b.inputs['Metallic'].default_value = look['metallic']; b.inputs['Roughness'].default_value = look['roughness']
    return m

# ---------- building blocks. Everything is built in glTF axes (y up) and turned for Blender (z up) on the way in ----------
def to_blender(p):
    x, y, z = p
    return (x, -z, y)
def obj(name, verts, faces, mat, bevel=0.0, smooth=True, subdiv=0):
    me = bpy.data.meshes.new(name); me.from_pydata([to_blender(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(material(mat))
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35)
    if subdiv:
        o.modifiers.new('subdiv', 'SUBSURF').levels = subdiv
    for poly in me.polygons:
        poly.use_smooth = smooth
    if smooth:
        w = o.modifiers.new('normals', 'WEIGHTED_NORMAL'); w.keep_sharp = True
        e = o.modifiers.new('edges', 'EDGE_SPLIT'); e.split_angle = math.radians(40)
    return o
def lathe(name, profile, mat, steps=96, axis='x', closed=False, **kw):
    """profile: (radius, along) points, spun round the axis. closed joins the last point back to the first."""
    verts, faces, n = [], [], len(profile)
    for s in range(steps):
        a = s / steps * TAU
        for r, t in profile:
            verts.append((t, r * math.cos(a), r * math.sin(a)) if axis == 'x' else (r * math.cos(a), t, r * math.sin(a)) if axis == 'y' else (r * math.cos(a), r * math.sin(a), t))
    for s in range(steps):
        for i in range(n if closed else n - 1):
            a, b = s * n + i, s * n + (i + 1) % n
            c, d = ((s + 1) % steps) * n + (i + 1) % n, ((s + 1) % steps) * n + i
            faces.append((a, b, c, d))
    return obj(name, verts, faces, mat, **kw)
def loft(name, rings, mat, cap=True, **kw):
    """rings: lists of points, all the same length, joined ring to ring into a skin."""
    n, verts, faces = len(rings[0]), [p for ring in rings for p in ring], []
    for r in range(len(rings) - 1):
        for i in range(n):
            a, b = r * n + i, r * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if cap:
        faces.append(tuple(range(n - 1, -1, -1))); faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return obj(name, verts, faces, mat, **kw)
def box(name, size, at, mat, **kw):
    sx, sy, sz = (s / 2 for s in size); x, y, z = at
    ring = lambda zz: [(x - sx, y - sy, zz), (x + sx, y - sy, zz), (x + sx, y + sy, zz), (x - sx, y + sy, zz)]
    return loft(name, [ring(z - sz), ring(z + sz)], mat, **kw)
def finish(name):
    """Apply modifiers, join everything in the scene into one object per material and export it."""
    bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    bpy.ops.object.convert(target='MESH')
    by_mat = {}
    for o in list(bpy.context.scene.objects):
        by_mat.setdefault(o.data.materials[0].name, []).append(o)
    for mat, group in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        group[0].name = mat; group[0].data.name = mat
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_tangents=False,
                              export_materials='EXPORT', export_cameras=False, export_lights=False)
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects for p in o.data.polygons)
    return os.path.getsize(path), tris
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------- wheels ----------
def spoke(name, x_face, thick, hub_r, rim_r, wide_hub, wide_rim, angle, lean=0.0, dish=0.0, twist=0.0):
    """One spoke from the hub to the rim in the wheel's plane (y, z), its face towards +x.
    lean: how far round the wheel the outer end sits from the inner end (radians). dish: how far the hub end sits
    behind the rim end along the axle (a deep-dish wheel has the hub well in)."""
    rings, steps = [], 10
    for s in range(steps + 1):
        k = s / steps
        # a straight line from the hub end to the rim end (turning the angle steadily instead would draw a spiral)
        py = math.cos(angle) * hub_r * (1 - k) + math.cos(angle + lean) * rim_r * k
        pz = math.sin(angle) * hub_r * (1 - k) + math.sin(angle + lean) * rim_r * k
        r = math.hypot(py, pz)
        w = (wide_hub + (wide_rim - wide_hub) * k) * (1 - 0.22 * math.sin(k * math.pi))     # waisted in the middle
        x = x_face - dish * (1 - k) ** 1.6 - 0.006 * math.sin(k * math.pi)                # a slight hollow along its length
        t = thick * (1 + 0.15 * (1 - k))
        ey, ez = math.cos(angle + lean) * rim_r - math.cos(angle) * hub_r, math.sin(angle + lean) * rim_r - math.sin(angle) * hub_r
        el = math.hypot(ey, ez); ty, tz = -ez / el, ey / el                              # across the spoke
        cy, cz = py / r, pz / r
        tw = twist * (k - 0.5)
        ring = []
        for side, depth in ((-1, 0), (-0.55, 1), (0.55, 1), (1, 0), (1, -1), (-1, -1)):       # a crowned face, flat back
            off = side * w / 2
            dx = (0.35 * t if depth > 0 else 0) if depth >= 0 else -t
            ring.append((x + dx + off * tw, cy * r + ty * off, cz * r + tz * off))
        rings.append(ring)
    return loft(name, rings, 'rim', bevel=thick * 0.12)
def wheel(design):
    clear()
    R, W = design.get('radius', 0.33), design.get('width', 0.225)            # tyre radius and width: about 225/40 R18
    rim = R * design.get('rim', 0.705); face = W * design.get('face', 0.36)
    # tyre: bead, bulged sidewall, rounded shoulder, tread with three grooves
    side = [(rim, 0.44), (rim * 1.04, 0.49), (R * 0.86, 0.5), (R * 0.93, 0.492), (R * 0.972, 0.455), (R * 0.992, 0.40), (R, 0.34)]
    tread = []
    for g in (0.24, 0.08, -0.08, -0.24):                                     # four narrow grooves round the tread
        tread += [(R, g + 0.02), (R * 0.985, g + 0.014), (R * 0.985, g - 0.014), (R, g - 0.02)]
    prof = [(r, -W * k) for r, k in side] + [(r, W * k) for r, k in reversed(tread)] + [(r, W * k) for r, k in reversed(side)]
    lathe('tyre', prof + [(rim * 0.985, W * 0.40), (rim * 0.985, -W * 0.40)], 'tyre', closed=True)
    # barrel: inner lip, drop centre, outer lip with a rolled edge
    lathe('barrel', [(rim * 1.035, -W * 0.5), (rim * 1.04, -W * 0.47), (rim, -W * 0.44), (rim * 0.93, -W * 0.3), (rim * 0.9, -W * 0.05),
                     (rim * 0.93, W * 0.2), (rim * 0.985, W * 0.40), (rim * 1.04, W * 0.47), (rim * 1.045, W * 0.5), (rim * 1.02, W * 0.505),
                     (rim * 0.975, W * 0.47), (rim * 0.955, W * 0.40), (rim * 0.93, W * 0.33), (rim * 0.9, W * 0.2), (rim * 0.87, -W * 0.05),
                     (rim * 0.9, -W * 0.3), (rim * 0.97, -W * 0.44), (rim * 1.0, -W * 0.5)], 'rim', closed=True)
    hub = R * 0.2; dish = W * design.get('dish', 0.0); x0 = face - dish
    # hub: a flanged centre with a cap, and five bolts
    lathe('hub', [(0.0, x0 - 0.05), (hub * 1.25, x0 - 0.05), (hub * 1.22, x0 + 0.004), (hub * 1.1, x0 + 0.02), (hub * 0.5, x0 + 0.024),
                  (hub * 0.47, x0 + 0.036), (hub * 0.4, x0 + 0.042), (0.0, x0 + 0.044)], 'rim', steps=64)
    for i in range(5):
        a = i / 5 * TAU + TAU / 10; r = hub * 0.78
        b = lathe(f'bolt{i}', [(0.0, 0.016), (0.0085, 0.016), (0.0095, 0.012), (0.0095, 0.0)], 'steel', steps=6, smooth=False)
        b.location = to_blender((x0 + 0.016, math.cos(a) * r, math.sin(a) * r))
    # brake disc behind the spokes, so the wheel is not see-through to nothing
    lathe('disc', [(hub * 0.9, x0 - 0.075), (rim * 0.78, x0 - 0.075), (rim * 0.78, x0 - 0.1), (hub * 0.9, x0 - 0.1)], 'steel', closed=True, steps=64)
    n = design['spokes']; reach = rim * 0.955; wide = R * design['wide']; thick = design.get('thick', 0.02)
    for i in range(n):
        a = i / n * TAU + math.pi / 2
        if design['style'] == 'single':
            spoke(f's{i}', face, thick, hub * 0.9, reach, wide * 1.5, wide, a, dish=dish)
        elif design['style'] == 'split':                                       # two thin blades that part towards the rim
            for sgn in (-1, 1):
                spoke(f's{i}{sgn}', face, thick, hub * 0.95, reach, wide, wide * 0.8, a + sgn * 0.05, lean=sgn * TAU / n * 0.2, dish=dish)
        elif design['style'] == 'mesh':                                        # two layers leaning opposite ways
            for sgn in (-1, 1):
                spoke(f's{i}{sgn}', face - (0 if sgn > 0 else thick * 0.5), thick * 0.8, hub, reach, wide, wide * 0.85, a, lean=sgn * TAU / n * 0.5, dish=dish)
        elif design['style'] == 'turbine':                                     # swept blades, like a fan
            spoke(f's{i}', face, thick, hub * 0.9, reach, wide * 1.3, wide * 1.1, a, lean=TAU / n * 0.55, dish=dish, twist=0.5)
    return finish(design['id'])

# ---------- body parts ----------
def aerofoil(chord, thick, camber, n=14):
    """A wing section in (z forward, y up): rounded nose at +z/2, sharp tail at -z/2, slightly curved."""
    up, down = [], []
    for i in range(n + 1):
        t = i / n; z = chord * (0.5 - t)
        half = thick * chord * 2.6 * (0.2969 * math.sqrt(t) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1015 * t ** 4)
        c = camber * chord * math.sin(math.pi * t)
        up.append((z, c + half)); down.append((z, c - half))
    return up + down[-2:0:-1]
def wing_spoiler():
    clear()
    span, chord, height = 1.36, 0.22, 0.2
    sec = aerofoil(chord, 0.11, -0.05)
    xs = [-span / 2 + span * i / 12 for i in range(13)]
    loft('blade', [[(x, height + y + 0.012 * math.cos(x / span * math.pi), z) for z, y in sec] for x in xs], 'carbon')
    for sgn in (-1, 1):                                                       # end plates
        x = sgn * span / 2
        plate = [(-0.13, -0.035), (-0.12, 0.06), (0.02, 0.075), (0.14, 0.03), (0.13, -0.045)]
        loft(f'plate{sgn}', [[(x - 0.004, height + y, z) for z, y in plate], [(x + 0.004, height + y, z) for z, y in plate]], 'carbon', bevel=0.002)
        # uprights: thin swan-neck plates from the boot lid to the underside of the blade
        ux = sgn * span * 0.27
        up = [(-0.05, 0.0), (0.06, 0.0), (0.05, height * 0.55), (0.02, height - 0.012), (-0.06, height - 0.012), (-0.07, height * 0.5)]
        loft(f'stand{sgn}', [[(ux - 0.005, y, z) for z, y in up], [(ux + 0.005, y, z) for z, y in up]], 'plastic', bevel=0.002)
        box(f'foot{sgn}', (0.05, 0.008, 0.15), (ux, 0.004, 0.0), 'plastic', bevel=0.003)
    return finish('wing-spoiler')
def ducktail():
    clear()
    span, rings = 1.3, []
    for i in range(25):
        u = i / 24 * 2 - 1; x = u * span / 2
        lift = 0.07 * (1 - abs(u) ** 4); back = 0.035 * (1 - u * u)            # tallest in the middle, falling to the corners
        # a wedge: flat base on the boot lid, sweeping up to a lip at the back
        rings.append([(x, 0.0, 0.11), (x, 0.004, 0.11), (x, 0.012 + lift * 0.35, 0.02), (x, 0.012 + lift, -0.085 - back),
                      (x, 0.004 + lift, -0.1 - back), (x, lift * 0.5, -0.07 - back * 0.5), (x, 0.0, -0.02)])
    loft('ducktail', rings, 'carbon', bevel=0.002)
    return finish('ducktail-spoiler')
def splitter():
    clear()
    span, rings = 1.7, []
    for i in range(33):
        u = i / 32 * 2 - 1; x = u * span / 2
        nose = 0.15 * (1 - abs(u) ** 2.6) + 0.03                                # reach in front of the bumper, rounded at the corners
        rings.append([(x, 0.0, 0.0), (x, 0.0, nose - 0.012), (x, -0.006, nose), (x, -0.018, nose), (x, -0.026, nose - 0.02), (x, -0.026, 0.0)])
    loft('blade', rings, 'carbon', bevel=0.0015)
    for sgn in (-1, 1):                                                       # support rods up to the bumper, and little end fences
        fx = sgn * (span / 2 - 0.012)
        fence = [(0.0, 0.0), (0.05, 0.0), (0.03, 0.045), (0.0, 0.03)]
        loft(f'fence{sgn}', [[(fx - 0.003, y, z) for z, y in fence], [(fx + 0.003, y, z) for z, y in fence]], 'carbon', bevel=0.001)
    return finish('front-splitter')
def exhaust_tip():
    clear()
    r, length, wall = 0.05, 0.2, 0.003
    # double-walled, with a rolled lip at the open end (-z, towards the back of the car) and a clamp collar at the pipe end
    prof = [(r * 0.62, 0.0), (r * 0.66, -0.03), (r, -0.07), (r, -length + 0.008), (r + 0.004, -length + 0.002), (r + 0.003, -length - 0.003),
            (r - 0.002, -length - 0.004), (r - wall - 0.004, -length + 0.004), (r - wall - 0.006, -0.08), (r * 0.62 - wall, -0.035), (r * 0.62 - wall, 0.0)]
    lathe('tip', prof, 'chrome', steps=72, axis='z', closed=True)
    lathe('core', [(r * 0.6, -0.05), (r * 0.6, -length * 0.8), (r * 0.56, -length * 0.8), (r * 0.56, -0.05)], 'plastic', steps=48, axis='z', closed=True)
    lathe('clamp', [(r * 0.66, 0.002), (r * 0.72, 0.002), (r * 0.72, -0.02), (r * 0.66, -0.02)], 'steel', steps=48, axis='z', closed=True)
    return finish('exhaust-tip')
def roof_box():
    clear()
    L, Wd, H = 1.9, 0.8, 0.36
    rings, nz, nr = [], 40, 36
    for i in range(nz + 1):
        t = i / nz; z = L * (t - 0.42)                                          # the nose is longer and lower than the tail
        k = (1 - abs(2 * t - 1) ** 2.6) ** 0.45 if 0 < t < 1 else 0.0
        k = max(k, 0.02); wide = Wd / 2 * k * (0.86 + 0.14 * math.sin(t * math.pi)); high = H * k * (0.7 + 0.3 * t)
        ring = []
        for j in range(nr):
            a = j / nr * TAU; c, s = math.cos(a), math.sin(a)
            sx = abs(c) ** 0.55 * (1 if c >= 0 else -1); sy = abs(s) ** 0.55 * (1 if s >= 0 else -1)   # squarer than an ellipse
            y = sy * high / 2 if s >= 0 else sy * high * 0.22                   # flat underside
            seam = 0.012 if abs(y - 0.0) < high * 0.06 and s >= 0 else 0.0        # a lip where lid meets base
            ring.append((sx * (wide + seam), 0.085 + high * 0.22 + y, z))
        rings.append(ring)
    loft('shell', rings, 'plastic', subdiv=1)
    for z in (-0.38, 0.38):                                                   # roof bars it clamps to, and their feet
        box(f'bar{z}', (1.1, 0.028, 0.055), (0.0, 0.06, z), 'steel', bevel=0.008)
        for sgn in (-1, 1):
            box(f'foot{z}{sgn}', (0.07, 0.06, 0.09), (sgn * 0.5, 0.03, z), 'plastic', bevel=0.008)
    return finish('roof-box')

WHEELS = [
    dict(id='wheel-five-spoke', name='Five spoke', style='single', spokes=5, wide=0.2, thick=0.024, blurb='Five broad spokes. The classic hot hatch wheel.'),
    dict(id='wheel-split-five', name='Split five spoke', style='split', spokes=5, wide=0.085, thick=0.02, blurb='Five pairs of thin blades that part towards the rim.'),
    dict(id='wheel-mesh', name='Mesh', style='mesh', spokes=10, wide=0.05, thick=0.016, blurb='Cross-laced mesh, the motorsport look.'),
    dict(id='wheel-multi-spoke', name='Multi spoke', style='single', spokes=15, wide=0.055, thick=0.018, blurb='Fifteen thin spokes for a lighter, busier face.'),
    dict(id='wheel-deep-dish', name='Deep dish six spoke', style='single', spokes=6, wide=0.15, thick=0.022, dish=0.3, face=0.4, blurb='Six spokes set deep behind a wide polished lip.'),
]
PARTS = [
    dict(id='wing-spoiler', name='Wing spoiler', kind='spoiler', make=wing_spoiler, mounts='boot lid', blurb='Carbon blade on two swan-neck uprights with end plates.'),
    dict(id='ducktail-spoiler', name='Ducktail spoiler', kind='spoiler', make=ducktail, mounts='boot lid', blurb='A low lip that sweeps up from the boot edge.'),
    dict(id='front-splitter', name='Front splitter', kind='splitter', make=splitter, mounts='front bumper', blurb='Flat carbon blade with a rounded nose and end fences.'),
    dict(id='exhaust-tip', name='Exhaust tip', kind='exhaust', make=exhaust_tip, mounts='tailpipe', blurb='Polished double-walled tip with a rolled edge, 100 mm across.'),
    dict(id='roof-box', name='Roof box', kind='roof', make=roof_box, mounts='roof bars', blurb='A 1.9 m roof box on a pair of bars.'),
]
catalogue = []
for d in WHEELS:
    size, tris = wheel(d)
    catalogue.append(dict(id=d['id'], name=d['name'], kind='wheel', file=d['id'] + '.glb', mounts='hub', about=d['blurb'], triangles=tris, bytes=size))
for d in PARTS:
    size, tris = d['make']()
    catalogue.append(dict(id=d['id'], name=d['name'], kind=d['kind'], file=d['id'] + '.glb', mounts=d['mounts'], about=d['blurb'], triangles=tris, bytes=size))
with open(os.path.join(OUT, 'parts.json'), 'w') as f:
    json.dump(dict(note='Drawn by ModDIY with tools/parts/make_parts.py. Our own designs, not copies of any maker\'s part.', parts=catalogue), f, indent=2)
for c in catalogue:
    print(f"{c['id']:22s} {c['triangles']:7d} triangles {c['bytes'] / 1024:7.0f} KB")
