"""Runs inside the Python 3.11 environment: one picture in, one vertex-coloured .glb out (TRELLIS.2, 512, low-VRAM)."""
import gc, json, os, sys, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

src, out, seed, faces, tex = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
ROOT = Path('/home/arij/car-models/t2')
RES = os.environ.get('T2_RES', '512')   # '512' or '1024' (1024 = the 1024_cascade pipeline)
t0 = time.time()
def say(msg): print(f'[{time.time() - t0:5.0f}s] {msg}', flush=True)

def cut_out_white_background(img, light=200, grey=14):
    rgb = np.asarray(img.convert('RGB')).astype(np.int16)
    lo, hi = rgb.min(axis=2), rgb.max(axis=2)
    labels, _ = ndimage.label((lo >= light) & (hi - lo <= grey))
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    car = ~np.isin(labels, edge[edge > 0])
    lab, n = ndimage.label(car)
    if n > 1:
        car = lab == (1 + int(np.argmax(ndimage.sum(car, lab, range(1, n + 1)))))
    car = ndimage.binary_opening(ndimage.binary_fill_holes(car), iterations=2)
    alpha = (ndimage.gaussian_filter(car.astype(np.float32), 1.0) * 255).clip(0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb.astype(np.uint8), alpha]), 'RGBA')

import torch
from huggingface_hub import hf_hub_download, snapshot_download
# TRELLIS.2's own exporter bakes the texture with nvdiffrast, whose licence allows research use only, so nvdiffrast is
# not installed and that exporter is never called. o_voxel still imports it by name when it loads; this empty stand-in
# answers that import. The export at the bottom of this file reads the colours straight from the voxels instead.
import types
sys.modules.setdefault('nvdiffrast', types.ModuleType('nvdiffrast'))
sys.modules.setdefault('nvdiffrast.torch', types.ModuleType('nvdiffrast.torch'))
from trellis2.pipelines import Trellis2ImageTo3DPipeline, rembg
import cumesh
from flex_gemm.ops.grid_sample import grid_sample_3d

say('fetching model files (first run downloads several GB)')
repo = 'microsoft/TRELLIS.2-4B'
config = json.loads(Path(hf_hub_download(repo, 'pipeline.json')).read_text())
args = config['args']
selected = {}
for name, stem in args['models'].items():
    if name.endswith('_1024') and RES == '512':
        continue                       # 512 only: skip downloading the 1024 models
    if stem.startswith('ckpts/'):
        source, relative = repo, stem
    else:
        owner, project, relative = stem.split('/', 2)
        source = owner + '/' + project
    j = hf_hub_download(source, relative + '.json'); hf_hub_download(source, relative + '.safetensors')
    selected[name] = j[:-5]
args['models'] = selected
dino = args['image_cond_model']['args']['model_name']
args['image_cond_model']['args']['model_name'] = snapshot_download(dino, allow_patterns=['*.json', '*.safetensors'])
class NoBackgroundModel:               # we cut the background out ourselves, so the default remover is never loaded
    def __init__(self): pass
    def to(self, *a, **k): return self
    def cpu(self): return self
rembg.NoBackgroundModel = NoBackgroundModel
args['rembg_model'] = {'name': 'NoBackgroundModel', 'args': {}}
args['low_vram'] = True
args['default_pipeline_type'] = '512' if RES == '512' else '1024_cascade'
model_dir = ROOT / f'resolved-model-{RES}'; model_dir.mkdir(exist_ok=True)
(model_dir / 'pipeline.json').write_text(json.dumps(config, indent=2))

# The T4 has no bfloat16 attention kernels in xformers, and these models run in bfloat16. Attention is done
# in float16 instead, and repeated in float32 if that ever overflows.
import xformers.ops as xops
_real_attention = xops.memory_efficient_attention
def _attention(q, k, v, *a, **kw):
    if q.dtype != torch.bfloat16:
        return _real_attention(q, k, v, *a, **kw)
    o = _real_attention(q.half(), k.half(), v.half(), *a, **kw)
    if not torch.isfinite(o).all():
        o = _real_attention(q.float(), k.float(), v.float(), *a, **kw)
    return o.to(torch.bfloat16)
if torch.cuda.get_device_capability()[0] < 8:   # T4 only; Ampere/Ada have bfloat16 attention kernels
    xops.memory_efficient_attention = _attention

say('loading models')
# The free Colab VM has about 12 GB of system RAM, too little to hold every model at once. Each model is
# read from disk only when the pipeline asks for it and dropped again when the pipeline parks it on the CPU.
import trellis2.models as t2_models
_real_from_pretrained = t2_models.from_pretrained
class LazyModel:
    __class__ = property(lambda self: torch.nn.Module)       # the pipeline checks isinstance(model, nn.Module)
    def __init__(self, path):
        if not (os.path.exists(path + '.json') and os.path.exists(path + '.safetensors')):
            raise FileNotFoundError(path)
        object.__setattr__(self, '_path', path); object.__setattr__(self, '_model', None)
        object.__setattr__(self, '_pending', {})
    def _load(self):
        if self._model is None:
            model = _real_from_pretrained(self._path).eval()
            for k, v in self._pending.items(): setattr(model, k, v)
            self._pending.clear(); object.__setattr__(self, '_model', model)
        return self._model
    def eval(self): return self
    def to(self, device, *a, **k):
        if str(device) == 'cpu': return self.cpu()
        self._load().to(device, *a, **k); return self
    def cpu(self):
        object.__setattr__(self, '_model', None); gc.collect(); torch.cuda.empty_cache(); return self
    def __getattr__(self, name): return getattr(self._load(), name)
    def __setattr__(self, name, value):
        if self._model is None: self._pending[name] = value
        else: setattr(self._model, name, value)
    def __call__(self, *a, **k): return self._load()(*a, **k)
t2_models.from_pretrained = LazyModel
pipeline = Trellis2ImageTo3DPipeline.from_pretrained(str(model_dir))
pipeline.low_vram = True
pipeline.cuda()

img = Image.open(src)
if not (img.mode == 'RGBA' and np.asarray(img)[..., 3].min() < 255):
    img = cut_out_white_background(img)
say(f'generating ({RES})')
torch.cuda.reset_peak_memory_stats()
with torch.inference_mode():
    mesh = pipeline.run(img, seed=seed, num_samples=1, pipeline_type=('512' if RES == '512' else '1024_cascade'), preprocess_image=True)[0]
    say(f'raw mesh: {mesh.vertices.shape[0]} vertices, {mesh.faces.shape[0]} triangles')
    mesh.simplify(16777216)
    say('cleaning the mesh and exporting')
    # the same clean-up TRELLIS.2 does before it bakes (fill holes, rebuild the surface, simplify), then one colour
    # per vertex read from the voxels. No texture and no renderer: tools/car-models/split_parts_t2.py only needs colours.
    aabb = torch.tensor([[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]], dtype=torch.float32, device=mesh.coords.device)
    voxel = torch.as_tensor(mesh.voxel_size, dtype=torch.float32, device=mesh.coords.device).expand(3)
    grid = ((aabb[1] - aabb[0]) / voxel).round().int()
    v, f = mesh.vertices.cuda(), mesh.faces.cuda()
    cm = cumesh.CuMesh(); cm.init(v, f)
    cm.fill_holes(max_hole_perimeter=3e-2)
    # 12 GB GPUs: the 1024 raw mesh (12M triangles) rebuilds to ~21M, which CuMesh cannot simplify in 12 GB.
    # Shrink it first; the 512 raw mesh (~3M) is under the cap and unchanged.
    cap = int(os.environ.get('T2_PRESIMPLIFY', '4000000'))
    if cm.num_faces > cap:
        cm.simplify(cap, verbose=True)
        say(f'pre-simplified: {cm.num_vertices} vertices, {cm.num_faces} triangles')
    gc.collect(); torch.cuda.empty_cache()
    v, f = cm.read()
    bvh = cumesh.cuBVH(v, f); v_ref, f_ref = v, f      # kept: colours are read at the closest point of this surface
    # The rebuild's size follows its grid (1024 grid: ~21M triangles, too many for 12 GB); T2_REMESH_RES sets a coarser one.
    R = int(os.environ.get('T2_REMESH_RES', '0')) or grid.max().item()
    cm.init(*cumesh.remeshing.remesh_narrow_band_dc(
        v, f, center=aabb.mean(dim=0), scale=(R + 3) / R * (aabb[1] - aabb[0]).max().item(),
        resolution=R, band=1, project_back=0, verbose=True, bvh=bvh))
    say(f'rebuilt surface: {cm.num_vertices} vertices, {cm.num_faces} triangles')
    cm.simplify(faces, verbose=True)
    v, f = cm.read()
    # The rebuilt surface sits up to a voxel away from the generated one, where the sparse colour volume is often empty
    # (that read as black specks). Sample at the closest point of the generated surface, as TRELLIS.2's exporter does.
    _, fid, uvw = bvh.unsigned_distance(v, return_uvw=True)
    p = (v_ref[f_ref[fid.long()]] * uvw.unsqueeze(-1)).sum(dim=1)
    attrs = grid_sample_3d(mesh.attrs, torch.cat([torch.zeros_like(mesh.coords[:, :1]), mesh.coords], dim=-1),
                           shape=torch.Size([1, mesh.attrs.shape[1], *grid.tolist()]),
                           grid=((p - aabb[0]) / voxel).reshape(1, -1, 3), mode='trilinear')
    attrs = attrs.reshape(-1, mesh.attrs.shape[1]) if attrs.shape[-1] == mesh.attrs.shape[1] else attrs.reshape(mesh.attrs.shape[1], -1).T
    rgb = (attrs[:, mesh.layout['base_color']].float().clamp(0, 1) * 255).round().byte().cpu().numpy()
    v, f = v.float().cpu().numpy(), f.cpu().numpy()
    v[:, 1], v[:, 2] = v[:, 2].copy(), -v[:, 1].copy()                   # z-up to the y-up a .glb uses
    import trimesh
    trimesh.Trimesh(v, f, vertex_colors=np.c_[rgb, np.full(len(rgb), 255, np.uint8)], process=False).export(out)
say(f'done: {out}, {os.path.getsize(out) / 1e6:.1f} MB, peak GPU {torch.cuda.max_memory_allocated() / 2**30:.1f} GB')
