import { setupCamera } from './camera';
import { createRenderer } from './renderer';
import { createAppState } from './state';
import './style.css';

const state = createAppState();
const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app element missing');

const video = setupCamera(state);
const renderer = createRenderer(app, video);

const resize = (): void => renderer.resize(state);
window.addEventListener('resize', resize);
resize();

function frame(): void {
  // Read the frame size every frame: it changes when a phone rotates.
  state.camera.videoWidth = video.videoWidth;
  state.camera.videoHeight = video.videoHeight;
  renderer.render(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
