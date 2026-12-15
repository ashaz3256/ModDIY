"""Brandless car reference pictures with FLUX.1-schnell (Apache 2.0), 4-bit, for a 12 GB GPU and 15 GB RAM.
usage: make_refs.py <outdir> <id>[,<id>...] [seed]"""
import sys, time, torch
from pathlib import Path
from diffusers import FluxPipeline, PipelineQuantizationConfig
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
ids = sys.argv[2].split(','); seeds = [int(x) for x in (sys.argv[3] if len(sys.argv) > 3 else '0').split(',')]
BODY = {
    'saloon': 'a generic four-door notchback saloon sedan with a short separate boot lid and a low roof that drops to the boot',
    'estate': 'a generic estate station wagon with a long roof and tailgate',
    'suv-small': 'a generic small compact crossover SUV',
    'suv-large': 'a generic large seven-seat SUV, boxy and tall',
    'coupe': 'a generic two-door sports coupe with a sloping fastback roof',
    'convertible': 'a generic two-door convertible roadster with the soft top folded down',
    'pickup': 'a generic double-cab pickup truck with an open load bed',
    'van': 'a generic small panel van with a tall roof and sliding side door',
    'city-car': 'a generic small three-door city car, short and tall',
    'mpv': 'a generic five-door family MPV people carrier with a one-box shape',
    'sports-car': 'a generic low mid-engine two-seat sports car',
}
STREET = {
    'street-1': 'a blue generic family hatchback parked at the kerb on an ordinary British residential street, terraced houses behind',
    'street-2': 'a red generic small SUV parked on a driveway in front of a suburban house, overcast daylight',
    'street-3': 'a black generic saloon parked in a supermarket car park, other cars far in the background',
}
def prompt(i):
    if i in STREET:
        return (f'Amateur smartphone photo of {STREET[i]}, photographed at a front three-quarter angle from about two metres away so the front and one whole side show, '
                'whole car in frame, smooth plain nose with a simple mesh grille, plain blank number plate, natural light, '
                'slightly imperfect framing, realistic, no people, no text')
    return (f'Studio product photo of {BODY[i]}, silver metallic paint, smooth plain nose with a simple mesh grille '
            'and clean body-coloured panels, plain blank white number plate, whole car in frame with space around it, front three-quarter view '
            "showing the front and the car's right side, wheels with five-spoke alloy rims, plain pure white seamless "
            'background, soft even studio lighting, sharp focus, realistic, no text, no people')
t0 = time.time()
import gc
from diffusers import FluxTransformer2DModel, BitsAndBytesConfig as DBnb
from transformers import T5EncoderModel, BitsAndBytesConfig as TBnb
REPO = 'black-forest-labs/FLUX.1-schnell'
# 15 GB of RAM cannot hold the whole pipeline (the first try was killed at 11.8 GB), so it runs in two phases:
# phase 1 loads only the text encoders (T5 in 4-bit) straight to the GPU and encodes every prompt; phase 2 frees them
# and loads the 4-bit transformer and the VAE, also straight to the GPU, and draws from the saved encodings.
t5 = T5EncoderModel.from_pretrained(REPO, subfolder='text_encoder_2', torch_dtype=torch.bfloat16, device_map='cuda',
        quantization_config=TBnb(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.bfloat16))
enc = FluxPipeline.from_pretrained(REPO, transformer=None, vae=None, text_encoder_2=t5, torch_dtype=torch.bfloat16).to('cuda')
emb = {}
with torch.no_grad():
    for i in ids:
        pe, ppe, _ = enc.encode_prompt(prompt(i), prompt_2=None, max_sequence_length=256)
        emb[i] = (pe.cpu(), ppe.cpu())
del enc, t5; gc.collect(); torch.cuda.empty_cache()
print(f'[{time.time() - t0:5.0f}s] prompts encoded', flush=True)
NF4 = Path('/home/arij/car-models/cache/flux-schnell-transformer-nf4')   # quantising from the 24 GB original takes
if NF4.exists():                                                           # 16 min on 15 GB of RAM, so it is done once
    tr = FluxTransformer2DModel.from_pretrained(NF4, torch_dtype=torch.bfloat16, device_map='cuda')
else:
    tr = FluxTransformer2DModel.from_pretrained(REPO, subfolder='transformer', torch_dtype=torch.bfloat16, device_map='cuda',
            quantization_config=DBnb(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_compute_dtype=torch.bfloat16))
    tr.save_pretrained(NF4)
pipe = FluxPipeline.from_pretrained(REPO, transformer=tr, text_encoder=None, text_encoder_2=None, tokenizer=None,
                                    tokenizer_2=None, torch_dtype=torch.bfloat16).to('cuda')
print(f'[{time.time() - t0:5.0f}s] loaded', flush=True)
for i, seed in [(i, sd) for i in ids for sd in seeds]:
    t = time.time()
    pe, ppe = emb[i]
    img = pipe(prompt_embeds=pe.cuda(), pooled_prompt_embeds=ppe.cuda(), num_inference_steps=4, guidance_scale=0.0,
               height=896, width=1152, generator=torch.Generator('cpu').manual_seed(seed)).images[0]
    img.save(out / f'{i}-s{seed}.jpg', quality=95)
    print(f'[{time.time() - t0:5.0f}s] {i}-s{seed} ({time.time() - t:.0f}s) peak GPU {torch.cuda.max_memory_allocated() / 2**30:.1f} GB', flush=True)
