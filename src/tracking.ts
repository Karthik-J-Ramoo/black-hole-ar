import { HandLandmarker, type HandLandmarkerOptions } from '@mediapipe/tasks-vision';
// Self-host the MediaPipe runtime through Vite so it is version-locked to the npm package.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { AppState, Delegate } from './state';

const MODEL_URL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;

/** Weight of the newest sample in the pipeline-latency moving average. */
const LATENCY_EMA = 0.1;

async function createLandmarker(): Promise<{ landmarker: HandLandmarker; delegate: Delegate }> {
  const options = (delegate: Delegate): HandLandmarkerOptions => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
  });
  const fileset = { wasmLoaderPath, wasmBinaryPath };
  try {
    const landmarker = await HandLandmarker.createFromOptions(fileset, options('GPU'));
    return { landmarker, delegate: 'GPU' };
  } catch (err) {
    console.warn('HandLandmarker GPU delegate unavailable; falling back to CPU.', err);
    const landmarker = await HandLandmarker.createFromOptions(fileset, options('CPU'));
    return { landmarker, delegate: 'CPU' };
  }
}

/**
 * Runs HandLandmarker on the same <video> that feeds the lens texture. Detection is paced
 * by requestVideoFrameCallback (one call per decoded camera frame) where available, and by
 * requestAnimationFrame with a currentTime check elsewhere.
 *
 * It also records the detection count (for the tracking rate) and the pipeline latency:
 * the time from the camera frame (its capture time, or failing that its presentation
 * time) to the landmarks being available.
 */
export function startTracking(video: HTMLVideoElement, state: AppState): void {
  const useRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let landmarker: HandLandmarker | null = null;
  let frameIndex = 0;
  let lastVideoTime = -1;
  let handle = 0;

  function detect(frameTime: number): void {
    if (!landmarker || !state.camera.running || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    frameIndex++;
    if (state.params.detectEveryOther && frameIndex % 2 !== 0) return;

    const result = landmarker.detectForVideo(video, performance.now());
    const t = state.tracking;
    t.landmarks = result.landmarks[0] ?? null;
    t.detections++;
    const latency = performance.now() - frameTime;
    t.pipelineMs =
      t.pipelineMs === 0 ? latency : t.pipelineMs + LATENCY_EMA * (latency - t.pipelineMs);
  }

  function onVideoFrame(_now: number, meta: VideoFrameCallbackMetadata): void {
    detect(meta.captureTime ?? meta.presentationTime);
    schedule();
  }

  function onAnimationFrame(): void {
    detect(performance.now());
    schedule();
  }

  function schedule(): void {
    handle = useRvfc
      ? video.requestVideoFrameCallback(onVideoFrame)
      : requestAnimationFrame(onAnimationFrame);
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
    .then(({ landmarker: lm, delegate }) => {
      landmarker = lm;
      state.tracking.delegate = delegate;
      schedule();
    })
    .catch((err: unknown) => {
      console.error('Hand tracking unavailable; drag to move the lens instead.', err);
    });
}
