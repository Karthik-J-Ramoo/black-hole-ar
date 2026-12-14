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
  };
}
