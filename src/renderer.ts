import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  VideoTexture,
  WebGLRenderer,
} from 'three';
import { coverFit } from './coords';
import type { AppState } from './state';
import vertexShader from './shaders/fullscreen.vert.glsl?raw';
import fragmentShader from './shaders/passthrough.frag.glsl?raw';

export interface Renderer {
  render(state: AppState): void;
  resize(state: AppState): void;
}

export function createRenderer(container: HTMLElement, video: HTMLVideoElement): Renderer {
  const gl = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: false });
  container.appendChild(gl.domElement);

  // The texture is left in NoColorSpace and the shader writes it straight out, so the
  // camera's sRGB values reach the screen unchanged.
  const texture = new VideoTexture(video);

  const uniforms = {
    uCam: { value: texture },
    uRes: { value: new Vector2(1, 1) },
    uCover: { value: new Vector2(1, 1) },
    uMirror: { value: 1 },
  };
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    resize(state) {
      state.pixelRatio = Math.min(window.devicePixelRatio, 2);
      gl.setPixelRatio(state.pixelRatio);
      gl.setSize(window.innerWidth, window.innerHeight);
      state.width = gl.domElement.width;
      state.height = gl.domElement.height;
    },

    render(state) {
      const cam = state.camera;
      quad.visible = cam.running && cam.videoWidth > 0;
      uniforms.uRes.value.set(state.width, state.height);
      uniforms.uCover.value.fromArray(
        coverFit(state.width, state.height, cam.videoWidth, cam.videoHeight),
      );
      uniforms.uMirror.value = cam.mirror ? 1 : 0;
      gl.render(scene, camera);
    },
  };
}
