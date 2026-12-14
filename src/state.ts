/** The single piece of mutable app state, created in main.ts and passed explicitly. */
export interface AppState {
  /** Canvas size in device pixels (the space all lens maths happens in). */
  width: number;
  height: number;
  pixelRatio: number;
}

export function createAppState(): AppState {
  return { width: 1, height: 1, pixelRatio: 1 };
}
