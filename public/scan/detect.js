// Finds the car in a photo, in the browser, with MediaPipe's object detector (Apache 2.0, see THIRD_PARTY.md).
// The library and model load from public CDNs on first use; no photo leaves the device for this check.
// The first load downloads about 10 MB and took about 16 s on a desktop connection, so the page starts it early.
// If it cannot load (offline, blocked) or is not ready within a few seconds of a photo, findCar returns undefined and
// that photo's framing check is skipped; later photos get it once loading finishes.
import { pickCar, pickPeople } from './photo-check.js';

const BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
let ready = null;

export function loadDetector(timeoutMs = 60000) {
  if (!ready) {
    const load = (async () => {
      const { FilesetResolver, ObjectDetector } = await import(BASE + '/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(BASE + '/wasm');
      return ObjectDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        scoreThreshold: 0.3,
        maxResults: 10,
        categoryAllowlist: ['car', 'truck', 'person'],
      });
    })();
    const timeout = new Promise((_, fail) => setTimeout(() => fail(new Error('detector timeout')), timeoutMs));
    ready = Promise.race([load, timeout]).catch((e) => {
      console.warn('Car detector unavailable, framing check skipped:', e.message);
      return null;
    });
  }
  return ready;
}

// canvas: the photo scaled to analysis size. Returns { car, people } in canvas pixels. car is a box, null (no car) or
// undefined (not checked); people is a list of boxes, or undefined when the detector was not available.
export async function findObjects(canvas, waitMs = 6000) {
  const detector = await Promise.race([loadDetector(), new Promise((ok) => setTimeout(() => ok(null), waitMs))]);
  if (!detector) return { car: undefined, people: undefined };
  try {
    const { detections } = detector.detect(canvas);
    return { car: pickCar(detections), people: pickPeople(detections) };
  } catch (e) {
    console.warn('Detection failed:', e.message);
    return { car: undefined, people: undefined };
  }
}
export const findCar = async (canvas, waitMs) => (await findObjects(canvas, waitMs)).car;
