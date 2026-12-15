"""Builds the TRELLIS.2 environment on Colab: Python 3.11, PyTorch 2.6 / CUDA 12.6, and the compiled extensions.
Install order and pinned versions follow soundling/TRELLIS.2-Colab (MIT), changed to run on a free T4
(xformers in place of FlashAttention, no API server)."""
import os, re, shutil, subprocess, sys, time
from pathlib import Path

ROOT = Path('/content/t2'); ROOT.mkdir(exist_ok=True)
LOG = ROOT / 'install.log'
VENV = ROOT / 'venv'; PY = str(VENV / 'bin/python')
REPO = ROOT / 'TRELLIS.2'
TRELLIS_REV = '75fbf0183001ed9876c8dbb35de6b68552ee08bd'   # microsoft/TRELLIS.2, MIT
ENV = dict(os.environ, DEBIAN_FRONTEND='noninteractive', PIP_NO_INPUT='1', PIP_DISABLE_PIP_VERSION_CHECK='1',
           GIT_TERMINAL_PROMPT='0', CC='/usr/bin/gcc-12', CXX='/usr/bin/g++-12',
           # One compile job at a time: parallel CUDA compiles ran the free Colab VM out of memory.
           MAX_JOBS='1', MAKEFLAGS='-j1', CMAKE_BUILD_PARALLEL_LEVEL='1')
T0 = time.time()

def step(title, args, cwd=None, done=None):
    if done and Path(done).exists():
        print(f'[{time.time() - T0:5.0f}s] {title}: already done', flush=True); return
    print(f'[{time.time() - T0:5.0f}s] {title} ...', flush=True)
    with LOG.open('a') as log:
        log.write(f'\n===== {title}: {args}\n'); log.flush()
        r = subprocess.run([str(a) for a in args], cwd=cwd, env=ENV, stdout=log, stderr=subprocess.STDOUT)
    if r.returncode != 0:
        tail = LOG.read_text(errors='replace').splitlines()[-45:]
        print('\n'.join(l[-220:] for l in tail))
        raise RuntimeError(f'"{title}" failed. The lines above are the end of {LOG}.')
    if done: Path(done).write_text('ok')

marks = ROOT / 'marks'; marks.mkdir(exist_ok=True)
gpu = subprocess.check_output(['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader'], text=True).strip()
print('GPU:', gpu, '| free disk GB:', shutil.disk_usage('/content').free // 2**30)

step('system packages', ['bash', '-c', 'apt-get update -qq && apt-get install -y -qq git build-essential gcc-12 g++-12 libjpeg-dev libpng-dev libgl1 libglib2.0-0 ninja-build'], done=marks / 'apt')
cuda = Path('/usr/local/cuda-12.6')
if not (cuda / 'bin/nvcc').exists():
    step('CUDA 12.6 compiler (large download)', ['apt-get', 'install', '-y', '-qq', '--no-install-recommends', 'cuda-toolkit-12-6'])
ENV.update(CUDA_HOME=str(cuda), CUDA_PATH=str(cuda), CUDACXX=str(cuda / 'bin/nvcc'), CUDAToolkit_ROOT=str(cuda),
           PATH=f"{cuda / 'bin'}:{ENV['PATH']}", LD_LIBRARY_PATH=f"{cuda / 'lib64'}:{ENV.get('LD_LIBRARY_PATH', '')}")
step('uv', [sys.executable, '-m', 'pip', 'install', '-q', 'uv'], done=marks / 'uv')
if not Path(PY).exists():
    step('Python 3.11 environment', [sys.executable, '-m', 'uv', 'venv', '--python', '3.11', '--seed', VENV])
def pip(title, *args, done=None):
    step(title, [PY, '-m', 'pip', 'install', '--progress-bar', 'off', *args], done=done)
pip('build tools', 'pip==25.2', 'setuptools==75.8.0', 'wheel==0.45.1', 'packaging==25.0', 'ninja==1.11.1.4', done=marks / 'tools')
pip('PyTorch 2.6 (CUDA 12.6)', 'torch==2.6.0+cu126', 'torchvision==0.21.0+cu126', '--index-url', 'https://download.pytorch.org/whl/cu126', done=marks / 'torch')
cons = ROOT / 'constraints.txt'; cons.write_text('torch==2.6.0+cu126\ntorchvision==0.21.0+cu126\nnumpy==2.2.6\ntransformers==4.57.1\n')
ENV['PIP_CONSTRAINT'] = str(cons)
pip('xformers', 'xformers==0.0.29.post3', '--index-url', 'https://download.pytorch.org/whl/cu126', done=marks / 'xformers')
pip('Python packages', 'numpy==2.2.6', 'transformers==4.57.1', 'huggingface-hub==0.35.3', 'safetensors==0.6.2', 'pillow==11.3.0',
    'scipy==1.15.3', 'einops==0.8.1', 'imageio==2.37.0', 'imageio-ffmpeg==0.6.0', 'tqdm==4.67.1', 'easydict==1.13',
    'opencv-python-headless==4.12.0.88', 'trimesh==4.7.4', 'kornia==0.8.1', 'timm==1.0.20', 'zstandard==0.24.0', 'plyfile==1.1.2',
    done=marks / 'pkgs')
arch = subprocess.check_output([PY, '-c', "import torch; assert torch.cuda.is_available(); print('.'.join(map(str, torch.cuda.get_device_capability())))"], env=ENV, text=True).strip()
ENV['TORCH_CUDA_ARCH_LIST'] = arch
print('GPU architecture:', arch)

def checkout(name, url, ref):
    dest = ROOT / name
    if not (dest / '.git').exists():
        step(f'download {name}', ['git', 'clone', '--filter=blob:none', url, dest])
        step(f'pin {name}', ['bash', '-c', f'git fetch -q origin {ref} && git checkout -q --detach FETCH_HEAD && git submodule update -q --init --recursive'], cwd=dest)
    return dest
checkout('TRELLIS.2', 'https://github.com/microsoft/TRELLIS.2.git', TRELLIS_REV)
pip('utils3d', 'git+https://github.com/EasternJournalist/utils3d.git@9a4eb15e4021b67b12c460c7057d642626897ec8', done=marks / 'utils3d')
for name, url, ref in [
    ('nvdiffrast', 'https://github.com/NVlabs/nvdiffrast.git', 'v0.4.0'),
    ('nvdiffrec', 'https://github.com/JeffreyXiang/nvdiffrec.git', 'b296927cc7fd01c2ac1087c8065c4d7248f72da4'),
    ('CuMesh', 'https://github.com/JeffreyXiang/CuMesh.git', '12289e1062f0603f2f0d0771b02e1395d247f26f'),
    ('FlexGEMM', 'https://github.com/JeffreyXiang/FlexGEMM.git', '6dd94a859c26ee8246888502eada3dd8ad85532e'),
]:
    pip(f'compile {name}', checkout(name, url, ref), '--no-build-isolation', done=marks / name)
pip('compile o-voxel', REPO / 'o-voxel', '--no-build-isolation', '--no-deps', done=marks / 'ovoxel')
check = "import torch, cumesh, flex_gemm, o_voxel, xformers.ops; import nvdiffrast.torch as dr; ctx = dr.RasterizeCudaContext(); q = torch.randn(1, 32, 4, 64, dtype=torch.float16, device='cuda'); assert torch.isfinite(xformers.ops.memory_efficient_attention(q, q, q)).all(); print('extensions OK')"
step('check the compiled extensions on the GPU', [PY, '-c', check])
print(f'[{time.time() - T0:5.0f}s] Install finished.')
