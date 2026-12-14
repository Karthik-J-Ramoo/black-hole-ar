import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { coverFit, videoToScreen } from './coords';
import { lutDeflection } from './lut';
import {
  einsteinRadiusPx,
  einsteinRingRadiusPx,
  pinchToThetaEFrac,
  shadowRadiusPx,
  smoothingGain,
} from './physics';
import type { AppState } from './state';

// MediaPipe hand landmark indices.
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
/** Wrist and the four finger bases: their mean is the palm centre. */
const PALM = [0, 5, 9, 13, 17] as const;

/** Normalised screen position (origin bottom-left) of a landmark. */
function toScreen(lm: NormalizedLandmark, state: AppState): [number, number] {
  const cam = state.camera;
  const cover = coverFit(state.width, state.height, cam.videoWidth, cam.videoHeight);
  return videoToScreen(lm.x, lm.y, cover, cam.mirror);
}

/**
 * Thumb–index distance divided by palm size (wrist to index MCP). Measured in video pixels
 * (z uses the x scale, as MediaPipe does) so the ratio is aspect- and distance-independent.
 */
function pinchRatio(lms: NormalizedLandmark[], w: number, h: number): number | null {
  const a = lms[THUMB_TIP];
  const b = lms[INDEX_TIP];
  const c = lms[WRIST];
  const d = lms[INDEX_MCP];
  if (!a || !b || !c || !d) return null;
  const dist = (p: NormalizedLandmark, q: NormalizedLandmark): number =>
    Math.hypot((p.x - q.x) * w, (p.y - q.y) * h, (p.z - q.z) * w);
  const palm = dist(c, d);
  return palm > 0 ? dist(a, b) / palm : null;
}

/** Updates the smoothed lens from hand, pointer or the no-hand rule, then derives pixels. */
export function updateGesture(state: AppState, dtSeconds: number): void {
  const { params, smooth } = state;
  // Landmarks persist between detections (which may run slower than rendering); the
  // tracker sets them to null when a frame has no hand.
  const hand = state.camera.running ? state.tracking.landmarks : null;

  let target: { x: number; y: number; thetaEFrac: number } | null;
  if (state.pointer.down || !hand) {
    target =
      state.pointer.down || params.noHand === 'centre'
        ? { x: state.home.x, y: state.home.y, thetaEFrac: params.thetaEFrac }
        : null; // 'hold': keep the last smoothed values
  } else {
    let x = 0;
    let y = 0;
    for (const i of PALM) {
      const lm = hand[i];
      if (!lm) continue;
      const [sx, sy] = toScreen(lm, state);
      x += sx / PALM.length;
      y += sy / PALM.length;
    }
    const ratio = pinchRatio(hand, state.camera.videoWidth, state.camera.videoHeight);
    const thetaEFrac =
      params.pinchMass && ratio !== null ? pinchToThetaEFrac(ratio) : params.thetaEFrac;
    target = { x, y, thetaEFrac };
  }

  if (target) {
    const k = smoothingGain(params.smoothing, dtSeconds);
    smooth.x += k * (target.x - smooth.x);
    smooth.y += k * (target.y - smooth.y);
    smooth.thetaEFrac += k * (target.thetaEFrac - smooth.thetaEFrac);
  }

  state.lens.centerX = smooth.x * state.width;
  state.lens.centerY = smooth.y * state.height;
  state.lens.thetaE = einsteinRadiusPx(smooth.thetaEFrac, state.width, state.height);
  state.lens.shadow = shadowRadiusPx(state.lens.thetaE, params.shadowFactor);
  const lut = params.mode === 'strong' ? state.lut : null;
  state.lens.ring = einsteinRingRadiusPx(
    state.lens.thetaE,
    state.lens.shadow,
    lut ? (b) => lutDeflection(lut, b) : null,
  );
}

/** Debug overlay: landmarks as dots and the palm centre as a ring, in device pixels. */
export function drawLandmarks(ctx: CanvasRenderingContext2D, state: AppState): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const lms = state.tracking.landmarks;
  if (!state.params.showLandmarks || !lms || !state.camera.running) return;

  ctx.fillStyle = 'white';
  ctx.strokeStyle = 'black';
  for (const lm of lms) {
    const [sx, sy] = toScreen(lm, state);
    ctx.beginPath();
    ctx.arc(sx * width, (1 - sy) * height, 4 * state.pixelRatio, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }

  ctx.strokeStyle = 'white';
  ctx.lineWidth = 2 * state.pixelRatio;
  ctx.beginPath();
  ctx.arc(state.lens.centerX, height - state.lens.centerY, 10 * state.pixelRatio, 0, 2 * Math.PI);
  ctx.stroke();
}
