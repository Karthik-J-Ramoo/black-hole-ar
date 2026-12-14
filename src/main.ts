import GUI from 'lil-gui';
import { setupCamera } from './camera';
import {
  einsteinRadiusPx,
  SHADOW_FACTOR_RANGE,
  shadowRadiusPx,
  THETA_E_FRAC_RANGE,
} from './physics';
import { createRenderer } from './renderer';
import { type AppState, createAppState } from './state';
import './style.css';

const state = createAppState();
const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app element missing');

const video = setupCamera(state);
const renderer = createRenderer(app, video);

const resize = (): void => renderer.resize(state);
window.addEventListener('resize', resize);
resize();

// Drag (mouse or touch) moves the lens centre.
function setTarget(e: PointerEvent): void {
  state.target.x = e.clientX / window.innerWidth;
  state.target.y = 1 - e.clientY / window.innerHeight;
}
renderer.canvas.addEventListener('pointerdown', (e) => {
  renderer.canvas.setPointerCapture(e.pointerId);
  setTarget(e);
});
renderer.canvas.addEventListener('pointermove', (e) => {
  if (e.buttons !== 0) setTarget(e);
});

const gui = new GUI({ title: 'Debug' });
gui.add(state.params, 'thetaEFrac', ...THETA_E_FRAC_RANGE, 0.005).name('θ_E (× short side)');
gui.add(state.params, 'shadowFactor', ...SHADOW_FACTOR_RANGE, 0.01).name('shadow (× θ_E)');
gui.close();

function updateLens(s: AppState): void {
  s.lens.centerX = s.target.x * s.width;
  s.lens.centerY = s.target.y * s.height;
  s.lens.thetaE = einsteinRadiusPx(s.params.thetaEFrac, s.width, s.height);
  s.lens.shadow = shadowRadiusPx(s.lens.thetaE, s.params.shadowFactor);
}

function frame(): void {
  // Read the frame size every frame: it changes when a phone rotates.
  state.camera.videoWidth = video.videoWidth;
  state.camera.videoHeight = video.videoHeight;
  updateLens(state);
  renderer.render(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
