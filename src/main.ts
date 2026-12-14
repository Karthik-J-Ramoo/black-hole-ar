import { WebGLRenderer } from 'three';
import { createAppState } from './state';
import './style.css';

const state = createAppState();
const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app element missing');

const renderer = new WebGLRenderer({ antialias: false });
app.appendChild(renderer.domElement);

function resize(): void {
  state.pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(state.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  state.width = renderer.domElement.width;
  state.height = renderer.domElement.height;
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop(() => renderer.clear());
