"""Quick preview of a coloured .glb (vertex colours or texture): z-buffered splats of dense surface samples, simple shading."""
import sys, numpy as np, trimesh
from PIL import Image
m = trimesh.load(sys.argv[1], force='mesh'); out = sys.argv[2]
pts, fid = trimesh.sample.sample_surface_even(m, 3_000_000) if False else trimesh.sample.sample_surface(m, 3_000_000)
if hasattr(m.visual, 'vertex_colors') and m.visual.kind == 'vertex':
    bary = trimesh.triangles.points_to_barycentric(m.triangles[fid], pts)
    col = (m.visual.vertex_colors[m.faces[fid]][:, :, :3] * bary[:, :, None]).sum(1)
else:
    uv = m.visual.uv; bary = trimesh.triangles.points_to_barycentric(m.triangles[fid], pts)
    puv = (uv[m.faces[fid]] * bary[:, :, None]).sum(1)
    col = trimesh.visual.color.uv_to_color(puv, m.visual.material.baseColorTexture if hasattr(m.visual.material, 'baseColorTexture') else m.visual.material.image)[:, :3]
nrm = m.face_normals[fid]
P = pts - m.bounds.mean(0)
S = 700; tiles = []
for yaw in (35, 90, 180, 215):
    a = np.radians(yaw); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    e = np.radians(15); Rx = np.array([[1, 0, 0], [0, np.cos(e), -np.sin(e)], [0, np.sin(e), np.cos(e)]])
    M = Rx @ R; q = P @ M.T; n = nrm @ M.T
    sc = S * 0.9 / (np.ptp(q[:, :2], 0).max())
    x = np.clip((q[:, 0] * sc + S / 2).astype(int), 0, S - 1); y = np.clip((S / 2 - q[:, 1] * sc).astype(int), 0, S - 1)
    pix = y * S + x; o = np.lexsort((-q[:, 2], pix)); first = np.unique(pix[o], return_index=True)[1]; sel = o[first]
    shade = 0.55 + 0.45 * np.abs(n[sel, 2])
    img = np.full((S * S, 3), 255.0); img[pix[sel]] = col[sel] * shade[:, None]
    tiles.append(img.reshape(S, S, 3).clip(0, 255).astype(np.uint8))
Image.fromarray(np.hstack(tiles)).save(out)
