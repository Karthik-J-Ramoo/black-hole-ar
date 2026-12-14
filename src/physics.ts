/**
 * Physics constants and mappings. The equations are those in the README "Physics" section.
 *
 * All lens maths is in device pixels: θ = pixel − lensCentre, and the shader evaluates the
 * point-mass lens equation (weak field)
 *
 *   β = θ − θ_E² · θ / |θ|²
 *
 * then samples the camera at lensCentre + β. Pixels with |θ| < R_shadow are black.
 */

export interface LensParams {
  /** Einstein radius θ_E as a fraction of the short side of the screen. */
  thetaEFrac: number;
  /** Shadow radius as a fraction of the Einstein radius: R_shadow = shadowFactor · θ_E. */
  shadowFactor: number;
}

export const DEFAULT_PARAMS: LensParams = { thetaEFrac: 0.15, shadowFactor: 0.5 };

export const THETA_E_FRAC_RANGE = [0.02, 0.45] as const;
export const SHADOW_FACTOR_RANGE = [0, 1] as const;

/**
 * θ_E in device pixels. Expressing it relative to the short screen side keeps the lens the
 * same apparent size on a phone and on a laptop.
 */
export function einsteinRadiusPx(thetaEFrac: number, width: number, height: number): number {
  return thetaEFrac * Math.min(width, height);
}

/** R_shadow in device pixels, R_shadow = shadowFactor · θ_E. */
export function shadowRadiusPx(thetaE: number, shadowFactor: number): number {
  return shadowFactor * thetaE;
}

/**
 * Photon-ring emphasis. For a radial lens β = βr(r) θ̂ an image at radius r has
 * magnification μ = 1 / |(βr/r) · dβr/dr|, which diverges on the Einstein ring (βr = 0).
 * Weak field: μ = 1 / |1 − (θ_E/r)⁴|. Strong field: βr = r − K α(b), dβr/dr = 1 − (K/R_px) α'(b).
 * Lensing conserves surface brightness, so resolved scenery is not brightened, but unresolved
 * highlights gain flux ∝ μ. The optional boost multiplies linear colour by
 * 1 + strength · clamp(ln μ / ln μ_sat, 0, 1).
 */
export const DEFAULT_RING_STRENGTH = 0.35;
export const RING_MU_SATURATION = 20;

/** Edge-fade width in video UV units, used when rays that leave the frame fade out. */
export const EDGE_FADE_UV = 0.08;

// ---------------------------------------------------------------------------------------
// Strong-field mode (README "Strong-field mode")
// ---------------------------------------------------------------------------------------

/** Critical impact parameter b_c = 3√3/2 in units of r_s: photons with b < b_c are captured. */
export const B_CRIT = (3 * Math.sqrt(3)) / 2;

/**
 * R_px, the number of screen pixels per r_s. The shadow edge is at b = b_c, so
 * R_shadow = b_c · R_px. The floor keeps a zero-size shadow finite: then every pixel has
 * b far beyond the table and the shader's 2/b fallback reproduces the weak-field lens.
 */
export function pxPerRs(shadowPx: number): number {
  return Math.max(shadowPx / B_CRIT, 1e-3);
}

/**
 * K in β = θ − K · α(b) · θ̂, with K = θ_E² / (2 R_px). At large b, α ≈ 2/b = 2 R_px / |θ|,
 * so K·α ≈ θ_E² / |θ| and the strong-field lens matches the weak-field one far from the hole.
 */
export function strongFieldK(thetaE: number, rpx: number): number {
  return (thetaE * thetaE) / (2 * rpx);
}

/**
 * Radius of the Einstein ring in device pixels: the r > R_shadow where β = 0. In weak field
 * that is θ_E. In strong field it is the root of r = K · α(r / R_px); the left side grows and
 * the right side falls with r, so the root is unique and bisection finds it.
 *
 * @param alpha α(b) in radians, or null for weak field.
 */
export function einsteinRingRadiusPx(
  thetaE: number,
  shadowPx: number,
  alpha: ((b: number) => number) | null,
): number {
  if (!alpha) return thetaE;
  const rpx = pxPerRs(shadowPx);
  const k = strongFieldK(thetaE, rpx);
  const f = (r: number): number => k * alpha(r / rpx) - r;
  let lo = Math.max(shadowPx, 1e-6) * (1 + 1e-9);
  if (f(lo) <= 0) return lo;
  let hi = Math.max(2 * thetaE, 2 * lo);
  while (f(hi) > 0) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// ---------------------------------------------------------------------------------------
// Gesture mapping (README "Gesture mapping")
// ---------------------------------------------------------------------------------------

/**
 * Pinch ratio = |thumb tip − index tip| / |wrist − index MCP|. Dividing by palm size makes it
 * independent of hand-to-camera distance. Ratios at or below the first value give the
 * smallest θ_E, ratios at or above the second give the largest.
 */
export const PINCH_RATIO_RANGE = [0.15, 1.3] as const;

/** θ_E range (fraction of the short screen side) reachable by pinching. */
export const PINCH_THETA_E_FRAC_RANGE = [0.04, 0.3] as const;

/** Linear, clamped map from pinch ratio to θ_E (fraction of the short screen side). */
export function pinchToThetaEFrac(ratio: number): number {
  const [r0, r1] = PINCH_RATIO_RANGE;
  const [e0, e1] = PINCH_THETA_E_FRAC_RANGE;
  const t = Math.min(1, Math.max(0, (ratio - r0) / (r1 - r0)));
  return e0 + t * (e1 - e0);
}

/** Default exponential smoothing factor α, defined per 60 Hz frame. */
export const DEFAULT_SMOOTHING = 0.25;

/**
 * Frame-rate-independent exponential smoothing: s ← s + k (target − s), with
 * k = 1 − (1 − α)^(60·dt), so α means the same thing at 30, 60 or 120 fps.
 */
export function smoothingGain(alpha: number, dtSeconds: number): number {
  return 1 - Math.pow(1 - alpha, 60 * dtSeconds);
}

/**
 * Time constant of that filter in ms: the lag before the lens covers 63% of a step,
 * τ = −1 / (60 ln(1 − α)) s. It is part of the lens-to-hand latency the HUD reports.
 */
export function smoothingTimeConstantMs(alpha: number): number {
  return alpha >= 1 ? 0 : -1000 / (60 * Math.log(1 - alpha));
}
