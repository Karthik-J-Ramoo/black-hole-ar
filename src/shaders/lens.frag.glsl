// Weak-field gravitational lensing of the camera image by a point mass.
// All lengths are in device pixels (gl_FragCoord space, origin bottom-left).

uniform sampler2D uCam;
uniform vec2 uRes;     // canvas size
uniform vec2 uCenter;  // lens centre
uniform float uThetaE; // Einstein radius θ_E
uniform float uShadow; // shadow radius R_shadow
uniform vec2 uCover;   // visible fraction of the video per axis (object-fit: cover)
uniform float uMirror; // 1.0 = flip x (front camera)

// Reflect UVs outside [0, 1] back into the image so deflected rays that leave the
// frame still land on real pixels instead of smearing the edge.
vec2 mirrorWrap(vec2 uv) {
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

void main() {
  vec2 theta = gl_FragCoord.xy - uCenter;
  float r2 = dot(theta, theta);

  if (r2 < uShadow * uShadow) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // Point-mass lens equation: β = θ − θ_E² · θ / |θ|²
  vec2 beta = theta - uThetaE * uThetaE * theta / max(r2, 1e-6);
  vec2 source = uCenter + beta;

  // Pixel -> video UV through the cover transform. The scale is uniform, so the
  // lens stays circular on any aspect ratio.
  vec2 uv = mirrorWrap((source / uRes - 0.5) * uCover + 0.5);
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;

  gl_FragColor = vec4(texture(uCam, uv).rgb, 1.0);
}
