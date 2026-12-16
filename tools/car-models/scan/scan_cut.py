"""Scan step 1: a phone photo of a car -> RGBA cut-out with the number plate blanked, ready for TRELLIS.2.
usage: scan_cut.py photo.jpg out.png
Background removal: BiRefNet (ZhengPeng7/BiRefNet, MIT), the remover TRELLIS.2 itself supports."""
import sys, numpy as np, torch
from PIL import Image
from scipy import ndimage
from transformers import AutoModelForImageSegmentation
from torchvision import transforms
src, out = sys.argv[1], sys.argv[2]
img = Image.open(src).convert('RGB')
img.thumbnail((2048, 2048))
net = AutoModelForImageSegmentation.from_pretrained('ZhengPeng7/BiRefNet', trust_remote_code=True).eval().cuda().half()
tf = transforms.Compose([transforms.Resize((1024, 1024)), transforms.ToTensor(),
                         transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])
with torch.no_grad():
    pred = net(tf(img).unsqueeze(0).cuda().half())[-1].sigmoid()[0, 0].float().cpu().numpy()
del net; torch.cuda.empty_cache()
alpha = np.asarray(Image.fromarray((pred * 255).astype(np.uint8)).resize(img.size, Image.BILINEAR)).astype(np.float32) / 255
car = alpha > 0.5
lab, n = ndimage.label(car)                                   # keep the biggest object: the car, not a passer-by
if n > 1:
    car = lab == 1 + int(np.argmax(ndimage.sum(car, lab, range(1, n + 1))))
    alpha = alpha * ndimage.binary_dilation(car, iterations=3)
rgb = np.asarray(img).astype(np.float32)

# blank the number plate: a bright, low-colour, wide rectangle in the lower half of the car. UK plates are white
# (front) or yellow (rear), about 4.7 times as wide as tall.
ys, xs = np.nonzero(car); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
hsv = np.asarray(img.convert('HSV')).astype(np.float32)
white = (hsv[..., 2] > 170) & (hsv[..., 1] < 60)
yellow = (hsv[..., 2] > 150) & (hsv[..., 1] > 90) & (hsv[..., 0] > 25) & (hsv[..., 0] < 50)
lower = np.zeros_like(car); lower[y0 + (y1 - y0) // 2:y1 + 1] = True
blanked = 0
for cand in (white, yellow):
    m = ndimage.binary_closing(cand & car & lower, iterations=2)
    lab, n = ndimage.label(m)
    for k, sl in enumerate(ndimage.find_objects(lab), 1):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        fill = (lab[sl] == k).sum() / (h * w)
        if h >= 6 and 2.5 < w / h < 7 and fill > 0.55 and w < 0.45 * (x1 - x0):
            ring = ndimage.binary_dilation(lab == k, iterations=4) & ~(lab == k) & car
            box = np.zeros_like(car); box[sl[0].start - 2:sl[0].stop + 2, sl[1].start - 2:sl[1].stop + 2] = True
            rgb[box] = np.median(rgb[ring], 0) if ring.any() else 200     # a blank plate in the car's own colour
            blanked += 1
print(f'cut out: car {x1 - x0}x{y1 - y0} px, {blanked} plate-like areas blanked')
Image.fromarray(np.dstack([rgb.clip(0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)]), 'RGBA').save(out)
