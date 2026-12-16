import sys, numpy as np, trimesh
from trimesh.smoothing import laplacian_calculation
src, out, it_all, it_paint = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
m = trimesh.load(src, force='mesh', process=False)
v = m.vertices.copy(); y = v[:, 1]
keep_v = (y > -0.2085) & (y < 0.1645)
f = m.faces[keep_v[m.faces].all(1)]
m = trimesh.Trimesh(v, f, vertex_colors=m.visual.vertex_colors, process=False); m.remove_unreferenced_vertices()
parts = [p for p in m.split(only_watertight=False) if len(p.faces) > 300]
m = trimesh.util.concatenate(parts); m.merge_vertices()
v = np.asarray(m.vertices).copy(); c = m.visual.vertex_colors[:, :3].astype(float); br = c.mean(1)
x, y, z = v.T
ground = y.min()
# wheels: dark tyre vertices low down, on the outside
tyre = (br < 40) & (y < ground + 0.16) & (np.abs(z) > 0.2)
xs = x[tyre]; split = 0.0
centres = []
for sgn in (-1, 1):
    sel = tyre & (np.sign(x - split) == sgn)
    cx = (np.percentile(x[sel], 1) + np.percentile(x[sel], 99)) / 2
    R = (np.percentile(x[sel], 99) - np.percentile(x[sel], 1)) / 2
    centres.append((cx, ground + R, R))
print('wheels (x, y, R):', centres)
wheel = np.zeros(len(v), bool)
for cx, cy, R in centres:
    wheel |= (np.hypot(x - cx, y - cy) < R * 1.04) & (np.abs(z) > 0.16)
red = (c[:, 0] - (c[:, 1] + c[:, 2]) / 2) > 35
belt = ground + 0.62 * (y.max() - ground)
print('belt', belt, 'bright share', (br > 150).mean())
lab = np.full(len(v), 4)                       # 4 trim (dark bits, underbody, grille)
lab[(br >= 50)] = 0                           # 0 paint
lab[(br < 105) & (y > belt - 0.03)] = 1        # 1 glass
lab[red] = 2                                   # 2 tail lights
lab[wheel & (br < 70)] = 5                    # 5 tyres
lab[wheel & (br >= 70)] = 3                   # 3 rims
# tidy the borders: each vertex takes the label most of its neighbours have (wheels and lights stay as found)
L0 = laplacian_calculation(m, equal_weight=True)
for _ in range(6):
    oh = np.stack([(lab == i).astype(float) for i in range(6)], 1)
    for _ in range(2): oh = L0.dot(oh) * 0.5 + oh * 0.5
    new = oh.argmax(1); fixed = np.isin(lab, [2, 3, 5]) | np.isin(new, [2, 3, 5])
    lab = np.where(fixed, lab, new)
names = ['paint', 'glass', 'taillights', 'rims', 'trim', 'tyres']
# smoothing: a little everywhere, more on the paint only
def taubin(v, L, mask, n, lam=0.5, mu=-0.53):
    for i in range(n):
        d = L.dot(v) - v
        v = v + (lam if i % 2 == 0 else mu) * d * mask[:, None]
    return v
L = laplacian_calculation(m, equal_weight=True)
v = taubin(v, L, np.ones(len(v)), it_all)
v = taubin(v, L, (lab == 0).astype(float), it_paint)
# faces: majority label
fl = lab[m.faces]; face_lab = np.where(fl[:, 0] == fl[:, 1], fl[:, 0], np.where(fl[:, 1] == fl[:, 2], fl[:, 1], fl[:, 0]))
scene = trimesh.Scene()
for i, n in enumerate(names):
    ff = m.faces[face_lab == i]
    if not len(ff): continue
    p = trimesh.Trimesh(v, ff, vertex_colors=m.visual.vertex_colors, process=False); p.remove_unreferenced_vertices()
    print(n, len(p.faces))
    scene.add_geometry(p, node_name=n, geom_name=n)
scene.export(out)
