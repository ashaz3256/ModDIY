// The car's outline in a photo, in the browser, with MediaPipe's image segmenter and the DeepLab v3 model (both
// Apache 2.0, see THIRD_PARTY.md), for the step 7 match between the studio car and the photos. Loaded from public CDNs
// on first use (about 3 MB); no photo leaves the device. If it cannot load, carMask returns undefined and the studio
// skips the outline check rather than guessing.
const BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite';
let ready = null;

export function loadSegmenter(timeoutMs = 60000) {
  if (!ready) {
    const load = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import(BASE + '/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(BASE + '/wasm');
      const segmenter = await ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      });
      const carClass = segmenter.getLabels().indexOf('car');
      if (carClass < 0) throw new Error('segmenter has no car class');
      return { segmenter, carClass };
    })();
    const timeout = new Promise((_, fail) => setTimeout(() => fail(new Error('segmenter timeout')), timeoutMs));
    ready = Promise.race([load, timeout]).catch((e) => {
      console.warn('Car outline unavailable, match check skipped:', e.message);
      return null;
    });
  }
  return ready;
}

// canvas: the photo, any size. Returns { classes: Uint8Array, width, height, carClass } or undefined.
export async function carMask(canvas, waitMs = 20000) {
  const s = await Promise.race([loadSegmenter(), new Promise((ok) => setTimeout(() => ok(null), waitMs))]);
  if (!s) return undefined;
  try {
    const result = s.segmenter.segment(canvas);
    const m = result.categoryMask;
    const out = { classes: Uint8Array.from(m.getAsUint8Array()), width: m.width, height: m.height, carClass: s.carClass };
    result.close?.();
    return out;
  } catch (e) {
    console.warn('Segmentation failed:', e.message);
    return undefined;
  }
}
