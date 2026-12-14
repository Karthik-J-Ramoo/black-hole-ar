// Gravitational lensing of the camera image by a Schwarzschild black hole, either with
// the weak-field point-mass lens equation or with the exact deflection angle from a LUT.
// All lengths are in device pixels (gl_FragCoord space, origin bottom-left).

uniform sampler2D uCam;
uniform vec2 uRes;     // canvas size
uniform vec2 uCenter;  // lens centre
uniform float uThetaE; // Einstein radius θ_E
uniform float uShadow; // shadow radius R_shadow
uniform vec2 uCover;   // visible fraction of the video per axis (object-fit: cover)
uniform float uMirror; // 1.0 = flip x (front camera)
uniform float uRingBoost; // photon-ring emphasis strength; 0 disables it
uniform float uMuSat;     // magnification at which the emphasis saturates
uniform float uEdgeMode;  // 0 = mirror-wrap, 1 = fade to black outside the frame
uniform float uEdgeFade;  // fade width in UV units

// Strong-field mode
uniform float uStrong;    // 1.0 = use the exact deflection α(b) from the LUT
uniform sampler2D uLut;   // α(b) samples, uniform in s = ln(b − b_c)
uniform float uLutCount;  // number of samples
uniform vec4 uLutRange;   // (b_c, b_max, s_min, s_max), b in units of r_s
uniform float uRpx;       // R_px, pixels per r_s
uniform float uK;         // K = θ_E² / (2 R_px)

// Reflect UVs outside [0, 1] back into the image so deflected rays that leave the
// frame still land on real pixels instead of smearing the edge.
vec2 mirrorWrap(vec2 uv) {
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

// Exact Schwarzschild deflection α(b) in radians; analytic 2/b beyond the table.
float deflection(float b) {
  if (b >= uLutRange.y) return 2.0 / b;
  float s = log(max(b - uLutRange.x, 1e-30));
  float x = clamp((s - uLutRange.z) / (uLutRange.w - uLutRange.z), 0.0, 1.0);
  // Map [0, 1] onto texel centres so the first and last samples are hit exactly.
  return texture(uLut, vec2((x * (uLutCount - 1.0) + 0.5) / uLutCount, 0.5)).r;
}

void main() {
  vec2 theta = gl_FragCoord.xy - uCenter;
  float r2 = max(dot(theta, theta), 1e-6);
  float r = sqrt(r2);

  // The lens is radial, β = βr(r) · θ̂. dβr/dr is kept for the magnification below.
  float betaR;
  float dBetaR;
  if (uStrong > 0.5) {
    // Strong field: β = θ − K · α(b) · θ̂ with b = |θ| / R_px
    float b = r / uRpx;
    betaR = r - uK * deflection(b);
    float h = 0.002 * b;
    float dAlpha = b + h >= uLutRange.y
      ? -2.0 / (b * b)
      : (deflection(b + h) - deflection(b - h)) / (2.0 * h);
    dBetaR = 1.0 - uK / uRpx * dAlpha;
  } else {
    // Point-mass lens equation: β = θ − θ_E² · θ / |θ|²
    float q = uThetaE * uThetaE / r2;
    betaR = r * (1.0 - q);
    dBetaR = 1.0 + q;
  }
  vec2 source = uCenter + betaR * theta / r;

  // Pixel -> video UV through the cover transform. The scale is uniform, so the
  // lens stays circular on any aspect ratio.
  vec2 uv = (source / uRes - 0.5) * uCover + 0.5;
  float fade = 1.0;
  if (uEdgeMode > 0.5) {
    vec2 outside = max(-uv, uv - 1.0);
    fade = 1.0 - smoothstep(0.0, uEdgeFade, max(max(outside.x, outside.y), 0.0));
    uv = clamp(uv, 0.0, 1.0);
  } else {
    uv = mirrorWrap(uv);
  }
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;

  // Work in (approximately) linear light so brightening behaves like adding flux.
  vec3 col = pow(texture(uCam, uv).rgb, vec3(2.2));

  // Photon-ring emphasis. A radial lens has magnification μ = 1 / |(βr/r) · dβr/dr|,
  // which diverges on the Einstein ring (βr = 0); in weak field it is 1 / |1 − (θ_E/r)⁴|.
  // Surface brightness of resolved scenery is conserved by lensing, but unresolved
  // highlights gain flux ∝ μ, so this optional boost is weighted by log μ and saturates
  // at μ = uMuSat.
  if (uRingBoost > 0.0) {
    float mu = 1.0 / max(abs(betaR / r * dBetaR), 1e-4);
    col *= 1.0 + uRingBoost * clamp(log(mu) / log(uMuSat), 0.0, 1.0);
  }

  // Antialiased shadow edge: one device pixel wide.
  float lit = uShadow > 0.0 ? smoothstep(uShadow - 0.5, uShadow + 0.5, r) : 1.0;

  gl_FragColor = vec4(pow(col * fade * lit, vec3(1.0 / 2.2)), 1.0);
}
