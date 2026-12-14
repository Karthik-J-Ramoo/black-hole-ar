import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { DeflectionLut } from './lut';
import { DEFAULT_PARAMS, DEFAULT_RING_STRENGTH, DEFAULT_SMOOTHING } from './physics';

export type Facing = 'user' | 'environment';

/** What the lens does when no hand is visible. */
export type NoHandMode = 'centre' | 'hold';

/** How rays that leave the camera frame are coloured. */
export type EdgeMode = 'wrap' | 'fade';

/** MediaPipe inference backend. */
export type Delegate = 'GPU' | 'CPU';

/** Weak-field point-mass lens, or exact Schwarzschild deflection from the LUT. */
export type LensMode = 'weak' | 'strong';

/** User-tunable settings, bound to lil-gui. */
export interface Params {
  mode: LensMode;
  /** Einstein radius θ_E as a fraction of the short screen side (used when pinch is off). */
  thetaEFrac: number;
  /** R_shadow = shadowFactor · θ_E. */
  shadowFactor: number;
  /** Brighten the image near the Einstein ring, weighted by magnification. */
  ringEmphasis: boolean;
  ringStrength: number;
  edgeMode: EdgeMode;
  /** Exponential smoothing factor α for lens position and mass (per 60 Hz frame). */
  smoothing: number;
  noHand: NoHandMode;
  /** Thumb–index pinch drives θ_E. */
  pinchMass: boolean;
  /** Run hand detection on every 2nd video frame instead of every frame. */
  detectEveryOther: boolean;
  /** Draw the tracked landmarks over the image. */
  showLandmarks: boolean;
  /** Show the performance HUD. */
  showHud: boolean;
  /** Draw reference circles at the predicted Einstein ring and shadow radii. */
  evaluation: boolean;
}

/** The single piece of mutable app state, created in main.ts and passed explicitly. */
export interface AppState {
  /** Canvas size in device pixels (the space all lens maths happens in). */
  width: number;
  height: number;
  pixelRatio: number;
  /** Deflection table; null until loaded, and strong-field mode needs it. */
  lut: DeflectionLut | null;
  camera: {
    running: boolean;
    facing: Facing;
    /** True when the displayed image and the landmarks must be flipped in x. */
    mirror: boolean;
    /** Native video frame size in pixels; 0 until the first frame arrives. */
    videoWidth: number;
    videoHeight: number;
    /** More than one camera is available, so the front/back toggle is useful. */
    canSwitch: boolean;
  };
  params: Params;
  tracking: {
    /** Backend in use; null until the landmarker has loaded. */
    delegate: Delegate | null;
    /** Landmarks of the tracked hand in raw video coordinates, or null when none is seen. */
    landmarks: NormalizedLandmark[] | null;
    /** Detections run so far (the HUD differentiates this into a rate). */
    detections: number;
    /** Moving average of camera-frame-to-landmarks time, in ms. */
    pipelineMs: number;
  };
  pointer: {
    down: boolean;
  };
  /** Rest position (normalised screen, origin bottom-left); drag moves it. */
  home: { x: number; y: number };
  /** Smoothed lens state in resolution-independent units. */
  smooth: { x: number; y: number; thetaEFrac: number };
  /** Lens as drawn this frame, in device pixels (gl_FragCoord space). */
  lens: {
    centerX: number;
    centerY: number;
    thetaE: number;
    shadow: number;
    /** Predicted Einstein ring radius for the current mode (θ_E in weak field). */
    ring: number;
  };
}

export function createAppState(): AppState {
  return {
    width: 1,
    height: 1,
    pixelRatio: 1,
    lut: null,
    camera: {
      running: false,
      facing: 'user',
      mirror: true,
      videoWidth: 0,
      videoHeight: 0,
      canSwitch: false,
    },
    params: {
      mode: 'weak',
      ...DEFAULT_PARAMS,
      ringEmphasis: true,
      ringStrength: DEFAULT_RING_STRENGTH,
      edgeMode: 'wrap',
      smoothing: DEFAULT_SMOOTHING,
      noHand: 'centre',
      pinchMass: true,
      detectEveryOther: false,
      showLandmarks: false,
      showHud: false,
      evaluation: false,
    },
    tracking: { delegate: null, landmarks: null, detections: 0, pipelineMs: 0 },
    pointer: { down: false },
    home: { x: 0.5, y: 0.5 },
    smooth: { x: 0.5, y: 0.5, thetaEFrac: DEFAULT_PARAMS.thetaEFrac },
    lens: { centerX: 0, centerY: 0, thetaE: 0, shadow: 0, ring: 0 },
  };
}
