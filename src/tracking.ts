import { HandLandmarker, type HandLandmarkerOptions } from '@mediapipe/tasks-vision';
// Self-host the MediaPipe runtime through Vite so it is version-locked to the npm package.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { AppState } from './state';

const MODEL_URL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;

async function createLandmarker(): Promise<HandLandmarker> {
  const options = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
  });
  const fileset = { wasmLoaderPath, wasmBinaryPath };
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (err) {
    console.warn('HandLandmarker GPU delegate unavailable; falling back to CPU.', err);
    return HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/**
 * Runs HandLandmarker on the same <video> that feeds the lens texture. Detection is paced
 * by requestVideoFrameCallback (one call per decoded camera frame) where available, and by
 * requestAnimationFrame with a currentTime check elsewhere.
 */
export function startTracking(video: HTMLVideoElement, state: AppState): void {
  const useRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let landmarker: HandLandmarker | null = null;
  let frameIndex = 0;
  let lastVideoTime = -1;
  let handle = 0;

  function detect(): void {
    if (!landmarker || !state.camera.running || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    frameIndex++;
    if (state.params.detectEveryOther && frameIndex % 2 !== 0) return;

    const now = performance.now();
    const result = landmarker.detectForVideo(video, now);
    state.tracking.landmarks = result.landmarks[0] ?? null;
    state.tracking.detectedAt = now;
  }

  function onFrame(): void {
    detect();
    schedule();
  }

  function schedule(): void {
    handle = useRvfc ? video.requestVideoFrameCallback(onFrame) : requestAnimationFrame(onFrame);
  }

  // A pending video-frame callback can be dropped when the stream is swapped (camera
  // toggle), so re-arm the loop whenever a new camera starts.
  document.addEventListener('camera-started', () => {
    if (!landmarker) return;
    if (useRvfc) video.cancelVideoFrameCallback(handle);
    else cancelAnimationFrame(handle);
    schedule();
  });

  createLandmarker()
    .then((lm) => {
      landmarker = lm;
      state.tracking.ready = true;
      schedule();
    })
    .catch((err: unknown) => {
      console.error('Hand tracking unavailable; drag to move the lens instead.', err);
    });
}
