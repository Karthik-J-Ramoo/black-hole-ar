// Fullscreen quad: the 2x2 plane already spans clip space, so no matrices are needed.
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
