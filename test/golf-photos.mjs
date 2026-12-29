// The four photos /scan asks for, as files to put in its file box: a Golf from the front, side and rear, and one wheel cut
// from the side photo and brightened, because as it was the page rightly turns it away as too dark. They are for tests only (test/fixtures/golf) and are not on the site.
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';

export const golfPhoto = (n) => readFileSync(new URL('./fixtures/golf/golf-' + n + '.jpg', import.meta.url));
export const golfScan = () => JSON.parse(readFileSync(new URL('./fixtures/golf/golf-build.json', import.meta.url), 'utf8'));
export function scanPhotos() {
  const side = jpeg.decode(golfPhoto('left'), { useTArray: true, formatAsRGBA: true });
  const [x0, y0, w, h] = [0.09 * side.width, 0.6 * side.height, 0.27 * side.width, 0.33 * side.height].map(Math.round), crop = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) crop.set(side.data.subarray(((y0 + y) * side.width + x0) * 4, ((y0 + y) * side.width + x0 + w) * 4), y * w * 4);
  for (let i = 0; i < crop.length; i++) if (i % 4 !== 3) crop[i] = Math.round(255 * (crop[i] / 255) ** 0.55);
  const file = (name, buffer) => ({ name: name + '.jpg', mimeType: 'image/jpeg', buffer });
  return [file('front', golfPhoto('front')), file('side', golfPhoto('left')), file('rear', golfPhoto('rear')), file('wheel', jpeg.encode({ data: crop, width: w, height: h }, 85).data)];
}
