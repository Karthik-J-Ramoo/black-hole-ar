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
