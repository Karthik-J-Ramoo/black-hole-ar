import {
  DataTexture,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  VideoTexture,
  WebGLRenderer,
} from 'three';
import { coverFit } from './coords';
import type { DeflectionLut } from './lut';
import { EDGE_FADE_UV, pxPerRs, RING_MU_SATURATION, strongFieldK } from './physics';
import type { AppState } from './state';
import vertexShader from './shaders/fullscreen.vert.glsl?raw';
import fragmentShader from './shaders/lens.frag.glsl?raw';

export interface Renderer {
  canvas: HTMLCanvasElement;
  /** The GPU can linearly filter 32-bit float textures (OES_texture_float_linear). */
  floatLinear: boolean;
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
    uCenter: { value: new Vector2(0, 0) },
    uThetaE: { value: 0 },
    uShadow: { value: 0 },
    uCover: { value: new Vector2(1, 1) },
    uMirror: { value: 1 },
    uRingBoost: { value: 0 },
    uMuSat: { value: RING_MU_SATURATION },
    uEdgeMode: { value: 0 },
    uEdgeFade: { value: EDGE_FADE_UV },
    uStrong: { value: 0 },
    uLut: { value: new DataTexture() },
    uLutCount: { value: 1 },
    uLutRange: { value: new Vector4(0, 0, 0, 1) },
    uRpx: { value: 1 },
    uK: { value: 0 },
  };
  let boundLut: DeflectionLut | null = null;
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
    canvas: gl.domElement,
    floatLinear: gl.extensions.has('OES_texture_float_linear'),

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
      uniforms.uCenter.value.set(state.lens.centerX, state.lens.centerY);
      uniforms.uThetaE.value = state.lens.thetaE;
      uniforms.uShadow.value = state.lens.shadow;
      uniforms.uCover.value.fromArray(
        coverFit(state.width, state.height, cam.videoWidth, cam.videoHeight),
      );
      uniforms.uMirror.value = cam.mirror ? 1 : 0;
      uniforms.uRingBoost.value = state.params.ringEmphasis ? state.params.ringStrength : 0;
      uniforms.uEdgeMode.value = state.params.edgeMode === 'fade' ? 1 : 0;
      const rpx = pxPerRs(state.lens.shadow);
      const lut = state.lut;
      if (lut && lut !== boundLut) {
        uniforms.uLut.value = lut.texture;
        uniforms.uLutCount.value = lut.count;
        uniforms.uLutRange.value.set(lut.bCrit, lut.bMax, lut.sMin, lut.sMax);
        boundLut = lut;
      }
      uniforms.uStrong.value = lut && state.params.mode === 'strong' ? 1 : 0;
      uniforms.uRpx.value = rpx;
      uniforms.uK.value = strongFieldK(state.lens.thetaE, rpx);
      gl.render(scene, camera);
    },
  };
}
