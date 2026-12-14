/**
 * Screen <-> video coordinate mapping for an object-fit: cover display.
 *
 * The video is scaled uniformly until it covers the canvas, then centred and cropped.
 * `cover` is the fraction of the video visible along each axis (<= 1), so a screen
 * position s in [0, 1]^2 maps to video UV (s - 0.5) * cover + 0.5. Because the scale
 * is uniform, a circle in screen pixels stays a circle in the video image.
 */
export function coverFit(
  screenW: number,
  screenH: number,
  videoW: number,
  videoH: number,
): [number, number] {
  if (videoW <= 0 || videoH <= 0) return [1, 1];
  const scale = Math.max(screenW / videoW, screenH / videoH);
  return [screenW / (videoW * scale), screenH / (videoH * scale)];
}

/**
 * Maps a raw video position (normalised, origin top-left, unmirrored, as MediaPipe reports
 * landmarks) to normalised screen coordinates (origin bottom-left). This is the exact
 * inverse of the shader's screen -> video mapping, including the front-camera mirror, so a
 * landmark lands on the pixel where that part of the hand is drawn.
 */
export function videoToScreen(
  x: number,
  y: number,
  cover: readonly [number, number],
  mirror: boolean,
): [number, number] {
  const u = mirror ? 1 - x : x;
  const v = 1 - y;
  return [(u - 0.5) / cover[0] + 0.5, (v - 0.5) / cover[1] + 0.5];
}
