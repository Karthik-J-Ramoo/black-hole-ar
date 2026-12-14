import { smoothingTimeConstantMs } from './physics';
import type { AppState } from './state';

/** Rates are averaged over windows of this length. */
const WINDOW_MS = 500;

export interface Hud {
  /** Call once per rendered frame. */
  update(state: AppState, now: number): void;
  /** Current readings, one per line (also used as the screenshot caption). */
  lines(state: AppState): string[];
}

export function createHud(el: HTMLElement): Hud {
  let windowStart = performance.now();
  let frames = 0;
  let detectionsAtStart = 0;
  let fps = 0;
  let trackingHz = 0;

  function lines(state: AppState): string[] {
    const t = state.tracking;
    const frameMs = fps > 0 ? 1000 / fps : 0;
    const smoothMs = smoothingTimeConstantMs(state.params.smoothing);
    const tracking = t.delegate ? `${trackingHz.toFixed(1)} Hz (${t.delegate})` : 'loading';
    // Lens-to-hand latency ≈ camera frame → landmarks, plus the smoothing filter's time
    // constant, plus one render frame until the result is on screen.
    const latency =
      t.detections > 0
        ? `≈ ${(t.pipelineMs + smoothMs + frameMs).toFixed(0)} ms ` +
          `(detect ${t.pipelineMs.toFixed(0)} + smooth ${smoothMs.toFixed(0)} + frame ${frameMs.toFixed(0)})`
        : 'no detections yet';
    const l = state.lens;
    return [
      `render   ${fps.toFixed(1)} fps`,
      `tracking ${tracking}`,
      `latency  ${latency}`,
      `mode     ${state.params.mode === 'strong' && state.lut ? 'strong field (LUT)' : 'weak field'}`,
      `θ_E      ${l.thetaE.toFixed(1)} px`,
      `R_shadow ${l.shadow.toFixed(1)} px`,
      `ring     ${l.ring.toFixed(1)} px`,
    ];
  }

  return {
    lines,
    update(state, now) {
      frames++;
      el.hidden = !state.params.showHud;
      const elapsed = now - windowStart;
      if (elapsed < WINDOW_MS) return;
      fps = (frames * 1000) / elapsed;
      trackingHz = ((state.tracking.detections - detectionsAtStart) * 1000) / elapsed;
      frames = 0;
      detectionsAtStart = state.tracking.detections;
      windowStart = now;
      if (!el.hidden) el.textContent = lines(state).join('\n');
    },
  };
}

/** Dashed circle with a label at 45° above (or below) the right-hand side. */
function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  label: string,
  pr: number,
  below = false,
): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.stroke();
  const d = r * Math.SQRT1_2;
  ctx.textBaseline = below ? 'top' : 'alphabetic';
  const tx = x + d + 4 * pr;
  const ty = below ? y + d + 4 * pr : y - d - 4 * pr;
  // Dark halo so the label stays legible over any scene.
  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3 * pr;
  ctx.strokeStyle = 'black';
  ctx.strokeText(label, tx, ty);
  ctx.restore();
  ctx.fillText(label, tx, ty);
}

/**
 * Evaluation overlay: dashed reference circles at the predicted Einstein ring and shadow
 * radii, so screenshots show the rendered ring and shadow against theory. Draws on top of
 * whatever the overlay canvas already holds this frame.
 */
export function drawEvaluation(ctx: CanvasRenderingContext2D, state: AppState): void {
  if (!state.params.evaluation || !state.camera.running) return;
  const pr = state.pixelRatio;
  const { centerX, thetaE, shadow, ring } = state.lens;
  const y = ctx.canvas.height - state.lens.centerY;
  const strong = state.params.mode === 'strong' && state.lut !== null;

  ctx.save();
  ctx.lineWidth = 1.5 * pr;
  ctx.setLineDash([6 * pr, 5 * pr]);
  ctx.font = `${12 * pr}px system-ui, sans-serif`;
  circle(
    ctx,
    centerX,
    y,
    ring,
    'deepskyblue',
    `${strong ? 'ring' : 'θ_E'} ${ring.toFixed(1)} px`,
    pr,
  );
  if (shadow > 0) {
    circle(ctx, centerX, y, shadow, 'orange', `R_shadow ${shadow.toFixed(1)} px`, pr);
  }
  if (strong && Math.abs(ring - thetaE) > 0.5) {
    ctx.setLineDash([2 * pr, 4 * pr]);
    ctx.globalAlpha = 0.6;
    circle(ctx, centerX, y, thetaE, 'deepskyblue', `θ_E ${thetaE.toFixed(1)} px`, pr, true);
  }
  ctx.restore();
}

/**
 * Saves a PNG of the lensed image, the overlay and a caption with the current readings.
 * Must run in the same task as the WebGL render (the drawing buffer is not preserved).
 */
export function saveScreenshot(
  glCanvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  caption: string[],
  pixelRatio: number,
): void {
  const out = document.createElement('canvas');
  out.width = glCanvas.width;
  out.height = glCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(glCanvas, 0, 0);
  ctx.drawImage(overlay, 0, 0);

  const size = 12 * pixelRatio;
  const pad = 8 * pixelRatio;
  ctx.font = `${size}px ui-monospace, monospace`;
  const w = Math.max(...caption.map((line) => ctx.measureText(line).width)) + 2 * pad;
  const h = caption.length * size * 1.35 + 2 * pad;
  ctx.fillStyle = 'rgb(0 0 0 / 0.6)';
  ctx.fillRect(0, out.height - h, w, h);
  ctx.fillStyle = 'white';
  ctx.textBaseline = 'top';
  caption.forEach((line, i) => {
    ctx.fillText(line, pad, out.height - h + pad + i * size * 1.35);
  });

  out.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `black-hole-ar-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}
