"""Turns a raw TRELLIS.2 car (one lump with an interior, coloured by vertex or by texture) into a studio-ready .glb.

    python split_parts_t2.py raw.glb out.glb [length_m] [right|left|none]

What it does, in order:
  1. keeps only the triangles that can be seen from outside (the raw file is about 3/4 hidden interior);
  2. removes the floor disc the model makes out of the picture's shadow;
  3. labels every triangle from its texture colour and where it sits: paint, front glass, rear glass, headlights,
     taillights, trim (everything dark), and for each wheel a rim and a tyre;
  4. smooths the paint and the glass;
  5. writes named pieces with plain named materials (no texture), in metres, wheels on the ground at y = 0,
     nose along +z, with the four wheels under nodes WHEEL_FL, WHEEL_FR, WHEEL_RL, WHEEL_RR.

Needs: numpy, scipy, trimesh, pillow, embreex. The thresholds were tuned on the first hatch; check a new car by eye.
"""
import sys
import numpy as np
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

src, out = sys.argv[1], sys.argv[2]
length_m = float(sys.argv[3]) if len(sys.argv) > 3 else 4.05
good_side = sys.argv[4] if len(sys.argv) > 4 else 'right'        # the side the picture showed: right, left, or none

geom = list(trimesh.load(src).geometry.values())[0]
if getattr(geom.visual, 'uv', None) is not None and geom.visual.material.baseColorTexture is not None:
    # a textured file: the colour of a triangle is the average of the texels it owns. Every triangle is drawn into the
    # texture's layout in a colour that is its number, which says who owns each texel.
    from PIL import Image, ImageDraw
    tex = np.asarray(geom.visual.material.baseColorTexture.convert('RGB')).astype(np.float32)
    H, W = tex.shape[:2]
    uvc = np.asarray(geom.visual.uv)[geom.faces]
    ids = Image.new('RGB', (W, H))
    draw = ImageDraw.Draw(ids)
    px = np.c_[uvc[:, :, 0].ravel() * (W - 1), (1 - uvc[:, :, 1].ravel()) * (H - 1)].reshape(-1, 6)
    for n, tri in enumerate(px.tolist(), 1):
        draw.polygon(tri, fill=(n & 255, (n >> 8) & 255, n >> 16))
    ids = np.asarray(ids).astype(np.int64)
    owner = (ids[..., 0] | (ids[..., 1] << 8) | (ids[..., 2] << 16)) - 1
    got = owner >= 0
    texels = np.bincount(owner[got], minlength=len(uvc))
    colour = np.stack([np.bincount(owner[got], tex[..., c][got], minlength=len(uvc)) for c in range(3)], 1) / np.maximum(texels, 1)[:, None]
    uv = uvc.mean(1)                                            # too small to own a texel: the colour at its middle
    at = tex[((1 - uv[:, 1]) * (H - 1)).round().astype(int).clip(0, H - 1), (uv[:, 0] * (W - 1)).round().astype(int).clip(0, W - 1)]
    colour[texels == 0] = at[texels == 0]
else:
    # a file with one colour per vertex (what tools/car-models/run_t2.py writes)
    colour = np.asarray(geom.visual.vertex_colors)[:, :3].astype(np.float32)[geom.faces].mean(1)

mesh = trimesh.Trimesh(geom.vertices, geom.faces, process=False)
mesh.merge_vertices(merge_tex=True, merge_norm=True)          # the raw file splits vertices along texture seams
V, F = mesh.vertices, mesh.faces
cen = mesh.triangles_center.copy()                         # writable: it is flipped below when the nose points the other way

# 1. seen from outside: a ray from the triangle escapes in at least one of 64 directions
rays = RayMeshIntersector(mesh)
i = np.arange(64) + 0.5
phi, th = np.arccos(1 - 2 * i / 64), np.pi * (1 + 5 ** 0.5) * i
seen = np.zeros(len(F), int)
outward = np.zeros((len(F), 3))
for d in np.c_[np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)]:
    free = ~rays.intersects_any(cen + d * 2e-3, np.tile(d, (len(F), 1)))
    seen += free
    outward[free] += d
keep = seen >= 1
flip = (mesh.face_normals * outward).sum(1) < 0                 # some raw triangles face inwards: turn them round
F[flip] = F[flip][:, ::-1]
print(f'{(flip & keep).sum()} triangles turned to face outwards')
adj = mesh.face_adjacency
grow = keep.copy()                                             # one ring more, to close pinholes
grow[adj[keep[adj[:, 1]], 0]] = True
grow[adj[keep[adj[:, 0]], 1]] = True
keep = grow

# 2. the floor disc
ground = V[:, 1].min()
keep &= cen[:, 1] > ground + 0.008

# the nose points along +z: taillights are the red end
bright = colour.mean(1)
red = keep & (colour[:, 0] > colour[:, 1] * 1.6) & (colour[:, 0] > 60)
if red.sum() and cen[red, 2].mean() > 0:
    V[:, [0, 2]] *= -1
    cen[:, [0, 2]] *= -1
    outward[:, [0, 2]] *= -1
half_len = np.abs(V[:, 2]).max()

# 3. labels
PAINT, GLASS_F, GLASS_R, HEAD, TAIL, TRIM, RIM, TYRE = range(8)
label = np.full(len(F), TRIM)
label[bright >= 45] = PAINT

# wheels. Only tyres reach the ground, so the dark faces just above it are the four contact patches. A slice of a
# circle of radius R cut h above its lowest point is 2*sqrt(2Rh - h*h) wide, which gives the centre and the radius.
spread = colour.max(1) - colour.min(1)
low_dark = keep & (bright < 45) & (np.abs(cen[:, 0]) > 0.12)
found, radii = [], []
GAP = 1.24                                                       # the arch opening, as a share of the tyre's radius
for sz in (1, -1):
    for sx in (1, -1):
        q = low_dark & (np.sign(cen[:, 2]) == sz) & (np.sign(cen[:, 0]) == sx)
        patch = q & (cen[:, 1] < ground + 0.02)
        if patch.sum() < 20:
            continue
        zc = (cen[patch, 2].min() + cen[patch, 2].max()) / 2
        for h in (0.014, 0.018, 0.022, 0.026):
            cut = q & (cen[:, 1] < ground + h) & (np.abs(cen[:, 2] - zc) < 0.11)
            w = (cen[cut, 2].max() - cen[cut, 2].min()) / 2
            radii.append((w * w + h * h) / (2 * h))
        found.append((sz, sx, zc))
R = float(np.median(radii)) if radii else 0                      # one radius for all four
print('wheel radius estimates', np.round(radii, 4), '->', round(R, 4))
wheels = []
for sz, sx, zc in found:
    dist = np.hypot(cen[:, 2] - zc, cen[:, 1] - (ground + R))
    q = keep & (np.sign(cen[:, 0]) == sx) & (dist < R * 1.03)
    x_out = np.percentile(np.abs(cen[q & (dist < R * 0.9), 0]), 99.5)     # the wheel's outer face
    inside = q & (np.abs(cen[:, 0]) > x_out - 0.07)
    spokes = inside & (bright > 60) & (spread < 40)
    rim_r = np.percentile(dist[spokes], 97) * 1.04 if spokes.sum() > 20 else R * 0.68
    label[inside] = TYRE
    label[inside & (dist < rim_r) & (bright > 60)] = RIM
    print(f'wheel {sz:+d}{sx:+d}: centre z {zc:.4f}, rim radius {rim_r:.4f}')
    # the model comes with tyre and arch fused. Open a gap round the tyre, as a real arch has, or the body would count
    # as touching the wheel before the car is lowered at all
    vdist = np.hypot(V[:, 2] - zc, V[:, 1] - (ground + R))
    near = (vdist[F] < R * GAP).any(1) & (np.sign(cen[:, 0]) == sx) & (np.abs(cen[:, 0]) > x_out - 0.07)
    keep &= ~near | inside
    wheels.append(dict(name='WHEEL_' + ('F' if sz > 0 else 'R') + ('L' if sx > 0 else 'R'), faces=inside, R=R))
in_wheel = np.isin(label, (RIM, TYRE))
keep &= in_wheel | (cen[:, 1] > ground + 0.03)                   # nothing of the body hangs lower than a kerb: stray bits of floor and tyre

belt = ground + 0.235                                           # top of the doors, as a share of a 0.4-tall car
dark = bright < 45
glass = dark & ~in_wheel & (cen[:, 1] > belt)
label[glass & (cen[:, 2] >= -0.03)] = GLASS_F
label[glass & (cen[:, 2] < -0.03)] = GLASS_R
lamp_band = (cen[:, 1] > ground + 0.19) & (cen[:, 1] < ground + 0.285)
label[~in_wheel & lamp_band & (cen[:, 2] < -half_len * 0.8) & (dark | (colour[:, 0] > colour[:, 1] * 1.3))] = TAIL
label[~in_wheel & dark & (cen[:, 1] > ground + 0.17) & (cen[:, 1] < ground + 0.25) & (cen[:, 2] > half_len * 0.76)
      & (np.abs(cen[:, 0]) > 0.08)] = HEAD

import os
if os.environ.get('SPLIT_DUMP'):
    np.savez(os.environ['SPLIT_DUMP'], cen=cen, colour=colour, label=label, keep=keep, ground=ground, half_len=half_len)
# tidy specks: a face none of whose neighbours shares its label takes theirs (wheels are left alone). Thin strips such
# as the pillars between the windows are only two or three faces wide, so nothing stronger than this is safe.
for _ in range(3):
    votes = np.zeros((len(F), 8), int)
    np.add.at(votes, (adj[:, 0], label[adj[:, 1]]), 1)
    np.add.at(votes, (adj[:, 1], label[adj[:, 0]]), 1)
    alone = votes[np.arange(len(F)), label] == 0
    new = votes.argmax(1)
    change = alone & ~in_wheel & ~np.isin(new, (RIM, TYRE)) & (votes.sum(1) > 0)
    label[change] = new[change]

# smooth the ripples out of the panels and the glass. Only vertices wholly inside one part move, so parts stay joined.
from scipy import sparse
kf = F[keep]
e = np.r_[kf[:, [0, 1]], kf[:, [1, 2]], kf[:, [2, 0]]]
A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V), len(V))).tocsr()
A = ((A + A.T) > 0).astype(np.float64)
deg = np.maximum(A.sum(1).A1, 1)[:, None]
def smooth(codes, rounds):
    inside = np.zeros(len(V), bool); inside[F[keep & np.isin(label, codes)].ravel()] = True
    inside[F[keep & ~np.isin(label, codes)].ravel()] = False
    for _ in range(rounds):
        for step in (0.5, -0.53):                                # Taubin: smooths without shrinking
            V[inside] += step * ((A @ V) / deg - V)[inside]
# a finer mesh has shorter edges, so the same reach takes more rounds
DENSE = float(np.clip(len(F) / 200000, 1, 4))
smooth((PAINT,), int(60 * DENSE))
smooth((GLASS_F, GLASS_R), int(10 * DENSE))

# the borders between parts follow the triangles, so they come out saw-toothed. Each border is a chain of vertices:
# slide every vertex of the chain towards the middle of its two chain neighbours, which straightens the teeth.
kl = label[keep]
ek = np.sort(np.r_[kf[:, [0, 1]], kf[:, [1, 2]], kf[:, [2, 0]]], axis=1)
el = np.tile(kl, 3)
order = np.lexsort((ek[:, 1], ek[:, 0])); ek, el = ek[order], el[order]
first = np.r_[True, (ek[1:] != ek[:-1]).any(1)]
start = np.flatnonzero(first); count = np.diff(np.r_[start, len(ek)])
lo, hi = np.minimum.reduceat(el, start), np.maximum.reduceat(el, start)
border = ek[start[((count == 1) | (lo != hi)) & ~np.isin(lo, (RIM, TYRE)) & ~np.isin(hi, (RIM, TYRE))]]
Bm = sparse.coo_matrix((np.ones(len(border)), (border[:, 0], border[:, 1])), shape=(len(V), len(V))).tocsr()
Bm = ((Bm + Bm.T) > 0).astype(np.float64)
chain = Bm.sum(1).A1 == 2                                        # ends and junctions of three parts stay where they are
for _ in range(int(40 * DENSE)):
    for step in (0.5, -0.53):
        V[chain] += step * ((Bm @ V) / 2 - V)[chain]
print(f'borders: {int(chain.sum())} vertices straightened')

# glass comes out crumpled, doubled or with gaps, which shows as stripes and holes. Each window area (two sides, front
# and rear) is replaced by a clean pane: a smooth curved sheet fitted to the outermost glass, laid over the same outline.
from scipy import ndimage
is_glass = keep & np.isin(label, (GLASS_F, GLASS_R))
facing = np.where(np.abs(outward[:, 0]) > np.abs(outward[:, 2]), 0, 2)      # side windows face x, the screens face z
basis = lambda q, u, v: np.c_[np.ones(len(q)), q[:, u], q[:, v], q[:, u] ** 2, q[:, u] * q[:, v], q[:, v] ** 2]
CELL = 0.0025
shell = np.flatnonzero(keep)
shell_rays = RayMeshIntersector(trimesh.Trimesh(V, F[shell], process=False))
new_V, new_F, new_label = [], [], []
for axis, side in ((0, 1), (0, -1), (2, 1), (2, -1)):
    sheet = np.flatnonzero(is_glass & (facing == axis) & (np.sign(outward[:, axis]) == side))
    if len(sheet) < 50:
        continue
    u, v = [a for a in range(3) if a != axis]
    P = V[F[sheet]].mean(1)
    lo = P[:, [u, v]].min(0) - 8 * CELL
    shape = tuple(((P[:, [u, v]].max(0) + 8 * CELL - lo) / CELL).astype(int) + 1)
    # look at the car from outside, one ray per cell: what is hit first, and how far in
    gi, gj = np.meshgrid(np.arange(shape[0]), np.arange(shape[1]), indexing='ij')
    origin = np.zeros((gi.size, 3))
    origin[:, u], origin[:, v], origin[:, axis] = lo[0] + (gi.ravel() + 0.5) * CELL, lo[1] + (gj.ravel() + 0.5) * CELL, side
    aim = np.zeros(3); aim[axis] = -side
    hit, ray, tri_hit = shell_rays.intersects_location(origin, np.tile(aim, (len(origin), 1)), multiple_hits=False)
    depth = np.full(gi.size, np.nan); depth[ray] = hit[:, axis]
    first = np.full(gi.size, -1); first[ray] = label[shell[tri_hit]]
    depth, first = depth.reshape(shape), first.reshape(shape)
    in_sheet = np.zeros(len(F), bool); in_sheet[sheet] = True     # the window as seen from outside, facing this way
    grid = np.zeros(gi.size, bool); grid[ray] = in_sheet[shell[tri_hit]]
    grid = grid.reshape(shape)
    grid = ndimage.binary_fill_holes(ndimage.binary_closing(grid, iterations=3))
    grid = ndimage.binary_opening(grid, iterations=2)             # drops specks
    parts, n_parts = ndimage.label(grid)                          # and stray dark patches away from the windows
    if n_parts > 1:
        size = ndimage.sum(grid, parts, np.arange(1, n_parts + 1))
        grid = np.isin(parts, 1 + np.flatnonzero(size >= 0.05 * size.max()))
    grid = ndimage.gaussian_filter(grid.astype(float), 2.0) > 0.5   # rounds the outline
    # bright patches inside a window (a reflection the model painted on) would sit in front of the pane: they go too
    core = ndimage.binary_erosion(grid, iterations=2)
    mine = np.flatnonzero(keep & (facing == axis) & (np.sign(outward[:, axis]) == side) & (label == PAINT))
    ci = ((cen[mine][:, u] - lo[0]) / CELL).astype(int); cj = ((cen[mine][:, v] - lo[1]) / CELL).astype(int)
    ok = (ci >= 0) & (ci < shape[0]) & (cj >= 0) & (cj < shape[1])
    inside_pane = np.zeros(len(mine), bool); inside_pane[ok] = core[ci[ok], cj[ok]]
    near = np.abs(cen[mine][:, axis] - np.where(np.isnan(depth[ci.clip(0, shape[0]-1), cj.clip(0, shape[1]-1)]), 9, depth[ci.clip(0, shape[0]-1), cj.clip(0, shape[1]-1)])) < 0.02
    is_glass[mine[inside_pane & near]] = True
    # the sheet: first through the painted frame round the window, then also through the glass that lies on it
    frame = ndimage.binary_dilation(grid, iterations=6) & ~grid & (first == PAINT)
    cells = np.c_[origin[:, u], origin[:, v]].reshape(shape + (2,))
    def fit(mask):
        q = np.zeros((mask.sum(), 3)); q[:, u], q[:, v] = cells[mask][:, 0], cells[mask][:, 1]
        return np.linalg.lstsq(basis(q, u, v), depth[mask], rcond=None)[0]
    def sheet_at(mask):
        q = np.zeros((mask.sum(), 3)); q[:, u], q[:, v] = cells[mask][:, 0], cells[mask][:, 1]
        return basis(q, u, v) @ coef
    known = (frame | grid) & ~np.isnan(depth)
    on = known
    for _ in range(6):                                           # settle on the layer most of it lies on
        coef = fit(on)
        gap = np.zeros(shape); gap[known] = depth[known] - sheet_at(known)
        on = known & (np.abs(gap - np.median(gap[on])) < 0.004)
    # A pillar between two door windows is as black as the glass, so colour cannot find it, but it stands a centimetre
    # proud of the glass. Columns of the window that sit out from the sheet become a strip of black trim.
    pillar = np.zeros_like(grid)
    if axis == 0:
        q = np.zeros((gi.size, 3)); q[:, u], q[:, v] = origin[:, u], origin[:, v]
        out_by = (depth - (basis(q, u, v) @ coef).reshape(shape)) * side
        out_by[~grid | np.isnan(depth)] = np.nan
        enough = (~np.isnan(out_by)).sum(0) >= 6
        profile = np.full(shape[1], -1.0)
        profile[enough] = np.nanmedian(out_by[:, enough], 0)
        runs, n_runs = ndimage.label(profile > 0.0015)
        cols = np.flatnonzero(enough)
        for r in range(1, n_runs + 1):
            run = np.flatnonzero(runs == r)
            if 6 <= len(run) <= 28 and run[0] > cols[0] + 10 and run[-1] < cols[-1] - 10:
                pillar[:, run] = grid[:, run]
                print(f'pillar on side {side:+d}: {len(run) * CELL * length_m / (2 * half_len) * 100:.0f} cm wide')
    def sheet_of(cells, forward, lab, backed):
        ci, cj = np.nonzero(cells)
        if not len(ci):
            return
        base = len(V) + sum(len(x) for x in new_V)
        quad = np.stack([np.c_[ci, cj], np.c_[ci + 1, cj], np.c_[ci + 1, cj + 1], np.c_[ci, cj + 1]], 1)
        flat, inverse = np.unique(quad.reshape(-1, 2), axis=0, return_inverse=True)
        pts = np.zeros((len(flat), 3))
        pts[:, u], pts[:, v] = lo[0] + flat[:, 0] * CELL, lo[1] + flat[:, 1] * CELL
        pts[:, axis] = basis(pts, u, v) @ coef + side * forward
        q4 = inverse.reshape(-1, 4) + base
        tri = np.r_[q4[:, [0, 1, 2]], q4[:, [0, 2, 3]]]
        n = np.cross(pts[tri[:, 1] - base] - pts[tri[:, 0] - base], pts[tri[:, 2] - base] - pts[tri[:, 0] - base])[:, axis]
        tri[n * side < 0] = tri[n * side < 0][:, ::-1]
        mid = pts[tri - base].mean(1)
        which = lab if lab is not None else np.where((axis == 2 and side > 0) | ((axis == 0) & (mid[:, 2] >= -0.03)), GLASS_F, GLASS_R)
        which = np.broadcast_to(which, (len(tri),)).copy()
        new_V.append(pts); new_F.append(tri); new_label.append(which)
        if backed:                                                 # a second sheet behind, facing in: a pane with no
            back = pts.copy(); back[:, axis] -= side * 0.006          # thickness shadows itself in speckles
            new_V.append(back); new_F.append(tri[:, ::-1] + len(pts)); new_label.append(which)
    sheet_of(grid, -0.0015, None, True)                           # the glass, a touch behind the bodywork
    sheet_of(pillar, 0.0012, TRIM, False)                         # the pillars, standing just proud of it
if new_V:
    keep &= ~is_glass                                            # the raw glass goes, panes replace it
    extra = sum(len(x) for x in new_F)
    V, F = np.vstack([V] + new_V), np.vstack([F] + new_F)
    label, keep = np.r_[label, np.concatenate(new_label)], np.r_[keep, np.ones(extra, bool)]
    for w in wheels:
        w['faces'] = np.r_[w['faces'], np.zeros(extra, bool)]

# A car is the same on both sides, but the model only saw one of them in the picture and guessed the other. Keep the
# half it saw and mirror it, so both flanks are equally good and reflections run evenly across the bonnet and roof.
if good_side in ('right', 'left'):
    sgn = -1 if good_side == 'right' else 1                      # the car's left is +x
    half = keep & ((V[F][:, :, 0] * sgn > 0).any(1))               # every triangle that reaches into the kept half
    body = np.zeros(len(V), bool); body[F[half & ~np.isin(label, (RIM, TYRE))].ravel()] = True
    V[body & (V[:, 0] * sgn < 0), 0] = 0                         # the cut edge lies exactly on the centre line
    other = np.arange(len(V)) + len(V)
    other[V[:, 0] == 0] = np.flatnonzero(V[:, 0] == 0)           # the two halves share the vertices on the centre line
    n_half = int(half.sum())
    F = np.r_[F[half], other[F[half]][:, ::-1]]
    V = np.r_[V, V * [-1, 1, 1]]
    label = np.r_[label[half], label[half]]
    keep = np.ones(len(F), bool)
    kept_letter, new_letter = ('R', 'L') if good_side == 'right' else ('L', 'R')
    mirrored = []
    for w in wheels:
        if w['name'].endswith(kept_letter):
            f = w['faces'][half]
            mirrored.append(dict(w, faces=np.r_[f, np.zeros(n_half, bool)]))
            mirrored.append(dict(w, name=w['name'][:-1] + new_letter, faces=np.r_[np.zeros(n_half, bool), f]))
    wheels = sorted(mirrored, key=lambda w: w['name'])
    # the two halves meet at an angle wherever the model was not quite square to the centre line: ease the paint
    # across the join, holding the centre-line vertices on the centre line
    pf = F[label == PAINT]
    pe = np.r_[pf[:, [0, 1]], pf[:, [1, 2]], pf[:, [2, 0]]]
    Am = sparse.coo_matrix((np.ones(len(pe)), (pe[:, 0], pe[:, 1])), shape=(len(V), len(V))).tocsr()
    Am = ((Am + Am.T) > 0).astype(np.float64)
    dm = np.maximum(Am.sum(1).A1, 1)[:, None]
    free = np.zeros(len(V), bool); free[pf.ravel()] = True; free[F[label != PAINT].ravel()] = False
    centre = V[:, 0] == 0
    for _ in range(int(25 * DENSE)):
        for step in (0.5, -0.53):
            V[free] += step * ((Am @ V) / dm - V)[free]
            V[centre, 0] = 0
    print(f'mirrored the {good_side} side: {n_half} triangles a side')

# drop loose bits: pieces of the body not joined to anything bigger (stray antenna tips, flecks of floor or interior).
# Wheels and the replacement panes are kept whatever their size.
from scipy.sparse.csgraph import connected_components
body_f = np.flatnonzero(keep & ~np.isin(label, (RIM, TYRE, GLASS_F, GLASS_R)))
be = np.r_[F[body_f][:, [0, 1]], F[body_f][:, [1, 2]], F[body_f][:, [2, 0]]]
G = sparse.coo_matrix((np.ones(len(be)), (be[:, 0], be[:, 1])), shape=(len(V), len(V)))
_, comp = connected_components(G, directed=False)
fc = comp[F[body_f][:, 0]]
sizes = np.bincount(fc)
loose = sizes[fc] < max(400, 0.002 * len(body_f))
keep[body_f[loose]] = False
print(f'dropped {int(loose.sum())} triangles in {int((sizes[np.unique(fc[loose])] > 0).sum())} loose pieces')

# 4. write
scale = length_m / (2 * half_len)
V = V * scale
V[:, 1] -= ground * scale
MATERIALS = {
    'paint': ([180, 184, 189], 0.7, 0.3), 'glass_front': ([26, 34, 41], 0.3, 0.05), 'glass_rear': ([26, 34, 41], 0.3, 0.05),
    'headlights': ([70, 78, 86], 0.6, 0.08), 'taillights': ([194, 22, 29], 0.7, 0.28), 'trim': ([16, 17, 20], 0.0, 0.7),
    'rim': ([201, 204, 209], 0.9, 0.3), 'tyre': ([12, 12, 13], 0.0, 0.9),
}

def piece(mask, material):
    m = trimesh.Trimesh(V, F[mask], process=False)
    m.remove_unreferenced_vertices()
    m.vertex_normals                                             # computed here so the file carries smooth normals
    rgb, metal, rough = MATERIALS[material]
    m.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        name=material, baseColorFactor=rgb + [255], metallicFactor=metal, roughnessFactor=rough))
    return m

scene = trimesh.Scene()
for code, name in ((PAINT, 'paint'), (GLASS_F, 'glass_front'), (GLASS_R, 'glass_rear'), (HEAD, 'headlights'),
                   (TAIL, 'taillights'), (TRIM, 'trim')):
    mask = keep & (label == code)
    if mask.any():
        scene.add_geometry(piece(mask, name), node_name=name, geom_name=name)
        print(f'{name:12s} {mask.sum():6d} triangles')
for w in wheels:
    scene.graph.update(frame_to=w['name'], frame_from=scene.graph.base_frame)
    for code, name in ((RIM, 'rim'), (TYRE, 'tyre')):
        mask = w['faces'] & (label == code)
        if mask.any():
            n = f"{w['name']}_{name}"
            scene.add_geometry(piece(mask, name), node_name=n, geom_name=n, parent_node_name=w['name'])
    print(f"{w['name']}: radius {w['R'] * scale:.3f} m, {w['faces'].sum()} triangles")
scene.export(out)
print('wrote', out)
