import { setupCamera } from './camera';
import { drawLandmarks, updateGesture } from './gesture';
import { createGui } from './gui';
import { loadDeflectionLut } from './lut';
import { createRenderer } from './renderer';
import { createAppState } from './state';
import { startTracking } from './tracking';
import './style.css';

const state = createAppState();
const app = document.querySelector<HTMLDivElement>('#app');
const debugCanvas = document.querySelector<HTMLCanvasElement>('#landmarks');
if (!app || !debugCanvas) throw new Error('page elements missing');
const ctx2d = debugCanvas.getContext('2d');
if (!ctx2d) throw new Error('2D canvas unavailable');
const debugCtx: CanvasRenderingContext2D = ctx2d;

const video = setupCamera(state);
const renderer = createRenderer(app, video);
createGui(state);
startTracking(video, state);

// Weak/strong toggle in the toolbar; it appears once the deflection table has loaded.
const modeBtn = document.querySelector<HTMLButtonElement>('#mode');
if (!modeBtn) throw new Error('#mode element missing');
const MODE_LABEL = { weak: 'Weak field', strong: 'Strong field' } as const;
modeBtn.addEventListener('click', () => {
  state.params.mode = state.params.mode === 'weak' ? 'strong' : 'weak';
});
loadDeflectionLut(renderer.floatLinear)
  .then((lut) => {
    state.lut = lut;
    modeBtn.hidden = false;
  })
  .catch((err: unknown) => {
    console.error('Deflection LUT unavailable; strong-field mode disabled.', err);
  });

function resize(): void {
  renderer.resize(state);
  debugCtx.canvas.width = state.width;
  debugCtx.canvas.height = state.height;
}
window.addEventListener('resize', resize);
resize();

// Drag (mouse or touch) moves the lens's rest position and overrides the hand while held.
function setHome(e: PointerEvent): void {
  state.home.x = e.clientX / window.innerWidth;
  state.home.y = 1 - e.clientY / window.innerHeight;
}
const canvas = renderer.canvas;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  state.pointer.down = true;
  setHome(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (state.pointer.down) setHome(e);
});
const release = (): void => {
  state.pointer.down = false;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  // Read the frame size every frame: it changes when a phone rotates.
  state.camera.videoWidth = video.videoWidth;
  state.camera.videoHeight = video.videoHeight;
  updateGesture(state, dt);
  renderer.render(state);
  drawLandmarks(debugCtx, state);
  const label = MODE_LABEL[state.params.mode];
  if (modeBtn && modeBtn.textContent !== label) modeBtn.textContent = label;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
