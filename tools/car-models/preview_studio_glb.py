"""Preview a studio .glb (named pieces, plain materials): z-buffered surface samples, 4 views."""
import sys, numpy as np, trimesh
from PIL import Image
sc = trimesh.load(sys.argv[1]); parts = []
for node in sc.graph.nodes_geometry:
    T, g = sc.graph[node]; m = sc.geometry[g].copy(); m.apply_transform(T)
    mat = getattr(m.visual, 'material', None)
    c = np.array(getattr(mat, 'baseColorFactor', None) if getattr(mat, 'baseColorFactor', None) is not None else [180, 180, 180, 255])[:3]
    if c.max() <= 1: c = c * 255
    n = max(2000, int(3_000_000 * m.area / sum(sc.geometry[x].area for x in sc.geometry)))
    p, f = trimesh.sample.sample_surface(m, n); parts.append((p, m.face_normals[f], np.tile(c, (len(p), 1))))
P = np.vstack([p[0] for p in parts]); N = np.vstack([p[1] for p in parts]); C = np.vstack([p[2] for p in parts]).astype(float)
P -= (P.min(0) + P.max(0)) / 2
S = 700; tiles = []
for yaw in (215, 270, 0, 35):
    a = np.radians(yaw); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    e = np.radians(15); Rx = np.array([[1, 0, 0], [0, np.cos(e), -np.sin(e)], [0, np.sin(e), np.cos(e)]])
    M = Rx @ R; q = P @ M.T; n = N @ M.T
    s = S * 0.9 / np.ptp(q[:, :2], 0).max()
    x = np.clip((q[:, 0] * s + S / 2).astype(int), 0, S - 1); y = np.clip((S / 2 - q[:, 1] * s).astype(int), 0, S - 1)
    pix = y * S + x; o = np.lexsort((-q[:, 2], pix)); sel = o[np.unique(pix[o], return_index=True)[1]]
    img = np.full((S * S, 3), 255.0); img[pix[sel]] = C[sel] * (0.5 + 0.5 * np.abs(n[sel, 2]))[:, None]
    tiles.append(img.reshape(S, S, 3).clip(0, 255).astype(np.uint8))
Image.fromarray(np.vstack([np.hstack(tiles[:2]), np.hstack(tiles[2:])])).save(sys.argv[2])
