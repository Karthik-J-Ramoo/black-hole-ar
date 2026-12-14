// Weak-field gravitational lensing of the camera image by a point mass.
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

// Reflect UVs outside [0, 1] back into the image so deflected rays that leave the
// frame still land on real pixels instead of smearing the edge.
vec2 mirrorWrap(vec2 uv) {
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

void main() {
  vec2 theta = gl_FragCoord.xy - uCenter;
  float r2 = max(dot(theta, theta), 1e-6);
  float r = sqrt(r2);

  // Point-mass lens equation: β = θ − θ_E² · θ / |θ|²
  vec2 beta = theta - uThetaE * uThetaE * theta / r2;
  vec2 source = uCenter + beta;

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

  // Photon-ring emphasis. A point-mass image at θ has magnification
  // μ = 1 / |1 − (θ_E/|θ|)⁴|, which diverges on the Einstein ring. Surface brightness of
  // resolved scenery is conserved by lensing, but unresolved highlights gain flux ∝ μ, so
  // this optional boost is weighted by log μ and saturates at μ = uMuSat.
  if (uRingBoost > 0.0) {
    float q = uThetaE * uThetaE / r2;
    float mu = 1.0 / max(abs(1.0 - q * q), 1e-4);
    col *= 1.0 + uRingBoost * clamp(log(mu) / log(uMuSat), 0.0, 1.0);
  }

  // Antialiased shadow edge: one device pixel wide.
  float lit = uShadow > 0.0 ? smoothstep(uShadow - 0.5, uShadow + 0.5, r) : 1.0;

  gl_FragColor = vec4(pow(col * fade * lit, vec3(1.0 / 2.2)), 1.0);
}
