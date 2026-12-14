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
