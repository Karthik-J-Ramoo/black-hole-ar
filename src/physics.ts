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
 * Photon-ring emphasis. A point-mass image at angle θ has magnification
 * μ = 1 / |1 − (θ_E/|θ|)⁴|, which diverges on the Einstein ring. Lensing conserves surface
 * brightness, so resolved scenery is not brightened, but unresolved highlights gain flux ∝ μ.
 * The optional boost multiplies linear colour by 1 + strength · clamp(ln μ / ln μ_sat, 0, 1).
 */
export const DEFAULT_RING_STRENGTH = 0.35;
export const RING_MU_SATURATION = 20;

/** Edge-fade width in video UV units, used when rays that leave the frame fade out. */
export const EDGE_FADE_UV = 0.08;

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
