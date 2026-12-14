# black-hole-ar

**Real-world gravitational lensing in the browser.** Hold up your hand and a virtual black hole appears in your palm. The live camera feed around it bends the way light bends around a real black hole: there is a dark shadow, an Einstein ring, and the background is distorted. Pinch your thumb and index finger to change its mass. Everything runs client-side in a WebGL2 fragment shader on top of `getUserMedia`. You need no app, no headset and no WebXR, so it works on phones and laptops alike. The default mode uses the weak-field point-mass lens equation. A strong-field mode uses exact Schwarzschild light deflection, precomputed offline from the null-geodesic integral into a lookup table. This is a university AR/VR course project. It will later become a camera mode on my main website.

> Status: pre-alpha. See the [Roadmap](#roadmap).

---

## How it meets Azuma's three AR criteria

Azuma (1997) defines augmented reality as a system that (1) combines real and virtual, (2) is interactive in real time, and (3) is registered in 3D. Here is how each one is met:

| Criterion | How black-hole-ar meets it |
| --- | --- |
| **Combines real and virtual** | The real scene comes from the live camera feed. The virtual black hole is not pasted on top of it. Instead, it changes *where every real pixel is sampled from*: the shader remaps the camera image through the lens equation. The virtual object is visible only through its effect on real light. |
| **Interactive in real time** | MediaPipe HandLandmarker tracks the hand every video frame. The palm sets the lens position, and the thumb–index pinch sets the mass (Einstein radius). The shader re-evaluates the lens for every pixel at display rate. |
| **Registered** | The lens is anchored to the tracked palm in screen space. Pixel-space maths with an aspect-correct cover-fit keeps the shadow circular and attached to the hand on any screen and in either camera orientation. Front-camera mirroring is applied consistently to both the image and the landmarks. The registration is 2D, so the limits are listed honestly under [Known limitations](#known-limitations). |

---

## Architecture

```mermaid
flowchart LR
    CAM["Camera (getUserMedia)"] --> VID["video element"]
    VID --> VT["THREE.VideoTexture"]
    VT --> SH["Lensing fragment shader (fullscreen quad)"]
    SH --> CANVAS["WebGL2 canvas"]

    VID --> MP["MediaPipe HandLandmarker"]
    MP --> GM["Gesture mapping (palm centre, pinch to mass, smoothing)"]
    GM --> UNI["Shader uniforms (uCenter, uThetaE, uShadow)"]
    UNI --> SH

    SOLVER["Offline geodesic solver (tools/gen_deflection_lut.py)"] -.-> LUT["Deflection LUT (public/lut/deflection.bin)"]
    LUT -.-> SH
```

Solid arrows are per-frame data flow in the browser. Dashed arrows are offline: the Python tool generates the strong-field lookup table once, and the app loads it as a static asset.

---

## Physics

### Weak-field mode (default)

This is the point-mass lens equation, evaluated for every pixel. Let θ = pixel − lensCentre, in pixels:

```
β = θ − θ_E² · θ / |θ|²
```

The shader samples the camera at `lensCentre + β`. Pixels with `|θ| < R_shadow` are drawn black. The Einstein radius θ_E (in pixels) is the "mass" control.

### Strong-field mode (lookup table)

All lengths are in units of the Schwarzschild radius r_s. Let `R_px` be the number of screen pixels per r_s. The dimensionless impact parameter is then

```
b = |θ| / R_px
```

Photons with b below the critical impact parameter are captured, so the shadow edge is at

```
b_c = 3√3 / 2 ≈ 2.598        R_shadow = 2.598 · R_px
```

The exact Schwarzschild deflection angle is given in terms of u = 1/r. The turning point u₀ is the root of `1/b² = u₀² (1 − u₀)` (the smallest positive root, which corresponds to the outermost turning point):

```
α(b) = 2 ∫₀^{u₀} du / sqrt(1/b² − u²(1 − u)) − π
```

This follows from the photon orbit equation (du/dφ)² = 1/b² − u²(1 − u) with r_s = 1. The integrand has an integrable inverse-square-root singularity at u = u₀. The substitution u = u₀(1 − t²) removes it, so the integral can be evaluated accurately with `scipy.integrate.quad`.

Sanity checks the generator enforces:

- **Large b:** α(b) → 2/b. This is the weak-field (Einstein) deflection 4GM/(c²b) = 2 r_s / b.
- **Near the critical value:** α(b) diverges logarithmically as b → b_c⁺. This is where the photon ring comes from.

**Mapping to the screen.** In the shader:

```
β = θ − K · α(b) · θ̂        with   K = θ_E² / (2 · R_px)
```

At large b, α ≈ 2/b, so K·α ≈ θ_E² / (R_px · b) = θ_E² / |θ|. This is exactly the weak-field term, so the two modes agree far from the hole and differ only in the strong-field region.

**Lookup table.** α(b) is tabulated for b ∈ [b_c + ε, ~50]. The samples are uniform in log(b − b_c), so they cluster densely near b_c where α changes fastest. The table is stored as a 1D float texture (R32F, linear filtering). Outside its range the shader falls back to the analytic 2/b.

### Rays that leave the frame

A deflected ray can point outside the camera image. In that case the UV is mirror-wrapped with `1.0 - abs(1.0 - mod(uv, 2.0))` so the image continues seamlessly. An edge-fade toggle is available as an alternative.

### Gesture mapping

- **Lens centre:** the mean of hand landmarks 0, 5, 9, 13 and 17 (wrist and finger bases, i.e. the palm).
- **Mass:** the distance between the thumb tip (4) and index tip (8), divided by palm size (the distance from landmark 0 to 5). This makes it independent of how far the hand is from the camera. The result is mapped to θ_E within a clamped range.
- **Smoothing:** position and mass are both exponentially smoothed, with a tunable factor.
- **No hand detected:** the lens eases back to the screen centre or holds its last position (toggle).

All physics constants and mappings live in `src/physics.ts`, with comments that cite the equations above.

---

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Build | Vite + TypeScript (strict) | Fast dev server, HTTPS via plugin, typed modules |
| Rendering | Three.js (`ShaderMaterial`, `OrthographicCamera`, `VideoTexture`, `DataTexture`) | Thin WebGL2 wrapper for a fullscreen-quad fragment shader |
| Camera | `navigator.mediaDevices.getUserMedia` | Gives readable camera pixels on every modern browser, including iOS Safari |
| Hand tracking | `@mediapipe/tasks-vision` `HandLandmarker` (GPU delegate) | 21 landmarks per hand in real time, in-browser, model served from `/public/models` |
| Debug UI | `lil-gui` | Sliders and toggles, collapsed by default |
| Dev HTTPS | `@vitejs/plugin-basic-ssl` | `getUserMedia` requires a secure context, including on LAN phone testing |
| Offline physics | Python 3 + NumPy + SciPy (`tools/`) | Accurate quadrature for the deflection integral |
| Deploy | Vercel (static build) | Free HTTPS hosting with no backend |

---

## Setup

> The app scaffold arrives in Commit 1. These steps describe the intended workflow.

### Prerequisites

- Node.js 20+ and npm
- Python 3.10+ with `numpy`, `scipy`, `matplotlib` (only needed to regenerate the LUT)

### Local development

```bash
npm install
npm run dev          # https://localhost:5173
```

### Testing on a phone over the LAN

`getUserMedia` only works in a secure context, so the dev server runs over HTTPS with a self-signed certificate.

```bash
npm run dev:lan      # vite --host, served over HTTPS
```

1. Put the phone on the same Wi-Fi network as the dev machine.
2. Open `https://<your-LAN-IP>:5173` on the phone. Vite prints the address.
3. Accept the self-signed certificate warning ("Advanced" → "Proceed" on Chrome; "Show Details" → "visit this website" on Safari).
4. Tap **Start** and allow camera access.

### Regenerating the deflection LUT

```bash
python tools/gen_deflection_lut.py
# writes public/lut/deflection.bin, public/lut/deflection.json, docs/deflection.png
```

### Deploying to Vercel

The app is a static build (`npm run build` writes to `dist/`). Either:

- import the GitHub repo in the Vercel dashboard (framework preset: Vite, output directory: `dist`), or
- deploy from the CLI: `npx vercel --prod`.

Vercel serves over HTTPS, so the camera works with no extra configuration.

---

## Technical constraints

These are fixed design decisions, not open questions.

1. **No WebXR.** In `immersive-ar` the browser composites the camera feed itself and the page cannot read its pixels. Raw camera access is Chrome-Android only, and iOS has no WebXR AR. So the app uses `getUserMedia` → `<video>` → `THREE.VideoTexture`.
2. **WebGL2 fragment shader, not compute.** WebGL2 has no compute shaders, so a compute-shader geodesic integrator cannot be ported. All lensing is per-pixel on a fullscreen quad (`THREE.ShaderMaterial`, orthographic camera).
3. **HTTPS everywhere.** `getUserMedia` requires a secure context. Development uses `@vitejs/plugin-basic-ssl` with `vite --host`, and production is on Vercel.
4. **iOS requirements.** iOS only plays inline video with `playsinline muted autoplay`, and only starts the camera from a user gesture, hence the **Start** button.
5. **Pixel-space maths.** Lens offsets are computed in pixels, then converted to UV with an aspect-correct object-fit: cover transform. Without this, the ring would turn into an ellipse on non-matching aspect ratios.
6. **Mirroring.** With the front camera, the x-axis is mirrored consistently in both the displayed image and the MediaPipe landmarks. Otherwise the lens drifts away from the hand.

---

## Known limitations

These will be expanded with measurements in Commit 8.

- Single field of view: rays can only sample what the camera sees, so light from behind the viewer is approximated by mirror-wrapping.
- 2D anchoring only: the lens follows the palm in screen space and has no depth.
- Flat source plane: the whole scene is treated as being at one distance behind the lens.
- No spin: Schwarzschild (non-rotating) only, not Kerr.

---

## Credits

- The physics inspiration and the geodesic approach come from [kavan010/black_hole](https://github.com/kavan010/black_hole) (fork: [Karthik-J-Ramoo/black_hole](https://github.com/Karthik-J-Ramoo/black_hole)). That repository has no license, so **no code is copied from it**. The maths in this project is reimplemented independently from the standard Schwarzschild null-geodesic equations.
- Hand tracking by [MediaPipe](https://developers.google.com/mediapipe) (Apache-2.0).
- R. T. Azuma, "A Survey of Augmented Reality", *Presence* 6(4), 1997.

## License

[MIT](LICENSE)

---

## Roadmap

- [x] **Commit 0** — `docs: initial README and repo scaffold`
- [ ] **Commit 1** — `chore: vite + typescript + three scaffold`
- [ ] **Commit 2** — `feat: camera passthrough on fullscreen quad`
- [ ] **Commit 3** — `feat: weak-field lensing shader with fixed centre`
- [ ] **Commit 4** — `feat: mediapipe hand tracking drives lens position and mass`
- [ ] **Commit 5** — `feat: shadow, photon-ring emphasis, edge handling`
- [ ] **Commit 6** — `feat: strong-field deflection LUT from schwarzschild geodesics`
- [ ] **Commit 7** — `feat: perf HUD and evaluation mode`
- [ ] **Commit 8** — `docs: deployment, results, screenshots`
