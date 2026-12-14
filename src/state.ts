import { DEFAULT_PARAMS, type LensParams } from './physics';

export type Facing = 'user' | 'environment';

/** The single piece of mutable app state, created in main.ts and passed explicitly. */
export interface AppState {
  /** Canvas size in device pixels (the space all lens maths happens in). */
  width: number;
  height: number;
  pixelRatio: number;
  camera: {
    running: boolean;
    facing: Facing;
    /** True when the displayed image (and later the landmarks) must be flipped in x. */
    mirror: boolean;
    /** Native video frame size in pixels; 0 until the first frame arrives. */
    videoWidth: number;
    videoHeight: number;
    /** More than one camera is available, so the front/back toggle is useful. */
    canSwitch: boolean;
  };
  /** User-tunable lens parameters (bound to lil-gui). */
  params: LensParams;
  /** Requested lens centre, normalised to [0, 1]^2 with the origin at the bottom-left. */
  target: { x: number; y: number };
  /** Lens as drawn this frame, in device pixels (gl_FragCoord space). */
  lens: { centerX: number; centerY: number; thetaE: number; shadow: number };
}

export function createAppState(): AppState {
  return {
    width: 1,
    height: 1,
    pixelRatio: 1,
    camera: {
      running: false,
      facing: 'user',
      mirror: true,
      videoWidth: 0,
      videoHeight: 0,
      canSwitch: false,
    },
    params: { ...DEFAULT_PARAMS },
    target: { x: 0.5, y: 0.5 },
    lens: { centerX: 0, centerY: 0, thetaE: 0, shadow: 0 },
  };
}
