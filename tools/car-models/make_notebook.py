"""Writes ModDIY_TRELLIS2.ipynb from install_t2.py and run_t2.py:  python make_notebook.py ModDIY_TRELLIS2.ipynb"""
import json, sys
from pathlib import Path
HERE = Path(__file__).parent
inst = (HERE / 'install_t2.py').read_text(); run = (HERE / 'run_t2.py').read_text()
def md(s): return {"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(True)}
def code(s): return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": s.strip("\n").splitlines(True)}
cells = [
md("""
# ModDIY: sharper brandless 3D cars with TRELLIS.2 (free Colab T4, experimental)

The newer TRELLIS.2 model gives crisper panels than the first notebook, but it is much heavier.
This runs it at its smallest setting (512) in low-memory mode. It may still run out of memory on the free GPU.

**Before you start**
1. Menu **Runtime → Change runtime type → T4 GPU → Save**.
2. One-off, on huggingface.co (free account): open https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m and
   accept the access terms, then make a **Read** token at https://huggingface.co/settings/tokens.
3. In Colab click the key icon on the left (**Secrets**), add a secret called `HF_TOKEN` with that token, and switch
   **Notebook access** on. (Or leave it: cell 2 asks for it in a hidden box.) Never paste the token into a code cell.

Cell 1 builds everything (20 to 40 minutes, once per session). Cell 2 checks the token. Cell 3 makes the car.

**Licences:** TRELLIS.2 code and weights are MIT (Microsoft). DINOv3 has Meta's own licence, which you accept in step 2.
TRELLIS.2's two NVIDIA renderers (nvdiffrast, nvdiffrec) are research-only, so this notebook does not install or use them:
the car comes out with one colour per corner point and no texture.
The install recipe follows soundling/TRELLIS.2-Colab (MIT). Nothing from these is shipped in the app.
"""),
code("# Cell 1: build the TRELLIS.2 environment (20-40 minutes the first time; safe to run again)\nINSTALL = " + repr(inst) + "\nopen('/content/install_t2.py', 'w').write(INSTALL)\nexec(compile(INSTALL, '/content/install_t2.py', 'exec'))\n"),
code("""
# Cell 2: Hugging Face token (needed once per session for the DINOv3 image model)
import os, subprocess
tok = None
try:
    from google.colab import userdata
    tok = userdata.get('HF_TOKEN')
except Exception as e:
    print('No HF_TOKEN secret available to this notebook:', type(e).__name__)
if not tok:
    import getpass
    tok = getpass.getpass('Paste your Hugging Face Read token (hidden), then press Enter: ').strip()
RUN_ENV = dict(os.environ, HF_TOKEN=tok, HF_HOME='/content/t2/hf-cache', PYTHONPATH='/content/t2/TRELLIS.2', PYTHONUNBUFFERED='1',
               OPENCV_IO_ENABLE_OPENEXR='1', PYTORCH_CUDA_ALLOC_CONF='expandable_segments:True',
               ATTN_BACKEND='xformers', SPARSE_ATTN_BACKEND='xformers', SPARSE_CONV_BACKEND='flex_gemm',
               LD_LIBRARY_PATH='/usr/local/cuda-12.6/lib64:' + os.environ.get('LD_LIBRARY_PATH', ''))
r = subprocess.run(['/content/t2/venv/bin/python', '-c', "from huggingface_hub import hf_hub_download; hf_hub_download('facebook/dinov3-vitl16-pretrain-lvd1689m', 'config.json'); print('Token works and DINOv3 access is approved.')"],
                   env=RUN_ENV, capture_output=True, text=True)
print(r.stdout or (r.stderr or '').strip().splitlines()[-1][:300])
assert r.returncode == 0, 'Accept the terms on the DINOv3 page (link at the top) with the same account as the token, then run this cell again.'
"""),
code("""
# Cell 3: make a car. Run again for each picture.
SEED = 1
IMAGE_URL = 'https://raw.githubusercontent.com/ashaz3256/moddiy/feature/own-car-models/tools/car-models/hatch-reference.jpg'
TARGET_FACES = 600000
TEXTURE_SIZE = 2048
RUN = """ + repr(run) + """
import os, subprocess, urllib.request
from google.colab import files
open('/content/run_t2.py', 'w').write(RUN)
if IMAGE_URL:
    name = os.path.basename(IMAGE_URL); open('/content/' + name, 'wb').write(urllib.request.urlopen(IMAGE_URL).read())
else:
    up = files.upload(); name = next(iter(up)); open('/content/' + name, 'wb').write(up[name])
out = f'/content/{os.path.splitext(name)[0]}-t2-seed{SEED}.glb'
p = subprocess.Popen(['/content/t2/venv/bin/python', '/content/run_t2.py', '/content/' + name, out, str(SEED), str(TARGET_FACES), str(TEXTURE_SIZE)],
                     env=RUN_ENV, cwd='/content/t2/TRELLIS.2', stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
tail = []
for line in p.stdout:
    line = line.rstrip()[-240:]; tail = (tail + [line])[-40:]
    if line.startswith('[') or 'Error' in line or 'error' in line: print(line, flush=True)
if p.wait() != 0:
    print('\\n'.join(tail)); raise RuntimeError('Generation failed; the lines above are the end of its output.')
files.download(out)
"""),
]
nb = {"cells": cells, "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"}, "kernelspec": {"name": "python3", "display_name": "Python 3"}, "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 0}
json.dump(nb, open(sys.argv[1], 'w'), indent=1)
