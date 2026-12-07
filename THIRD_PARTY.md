# Third-party code, models and data

| What | Source | Licence | What we use | Where |
| --- | --- | --- | --- | --- |
| MediaPipe Tasks Vision 1.3.0 | https://www.npmjs.com/package/@mediapipe/tasks-vision (loaded from cdn.jsdelivr.net at runtime, not copied into the repo) | Apache 2.0 | `ObjectDetector` to find the car's bounding box in the browser for the photo framing check | `public/scan/detect.js` |
| jpeg-js 0.4.4 | https://github.com/eugeneware/jpeg-js (npm dependency) | BSD-3-Clause | Decoding the scan photos on the server so paint and ride height can be measured from pixels | `lib/scan/analyse.mjs` |
| EfficientDet-Lite0 (int8) object detection model | https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite (MediaPipe model, loaded at runtime) | Apache 2.0 | COCO `car` / `truck` detections | `public/scan/detect.js` |

The blur and exposure checks (`public/scan/photo-check.js`) and the shot outlines (`public/scan/outlines.js`) are our
own code and drawings.
