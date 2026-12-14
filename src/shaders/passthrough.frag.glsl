uniform sampler2D uCam;
uniform vec2 uRes;    // canvas size in device pixels
uniform vec2 uCover;  // visible fraction of the video per axis (object-fit: cover)
uniform float uMirror; // 1.0 = flip x (front camera)

void main() {
  vec2 screenUv = gl_FragCoord.xy / uRes;
  vec2 uv = (screenUv - 0.5) * uCover + 0.5;
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  gl_FragColor = vec4(texture(uCam, uv).rgb, 1.0);
}
