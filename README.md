# black-hole-ar

**Real-world gravitational lensing in the browser.** Hold up your hand and a virtual black hole appears in your palm. The live camera feed around it bends the way light bends around a real black hole: there is a dark shadow, an Einstein ring, and the background is distorted. Pinch your thumb and index finger to change its mass. Everything runs client-side in a WebGL2 fragment shader on top of `getUserMedia`. You need no app, no headset and no WebXR, so it works on phones and laptops alike. The default mode uses the weak-field point-mass lens equation. A strong-field mode uses exact Schwarzschild light deflection, precomputed offline from the null-geodesic integral into a lookup table. This is a university AR/VR course project. It will later become a camera mode on my main website.

**Live demo: <https://black-hole-ar.vercel.app>** (camera required; tap **Start**). Hold a hand up to the camera, or drag on the screen to move the lens. **Flip** switches cameras, the mode button switches between weak and strong field, and **Debug** opens the tuning and evaluation panel.

![Strong-field lens over a test grid](docs/screenshots/grid-strong.png)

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

**Lookup table.** α(b) is tabulated for b ∈ [b_c + 10⁻⁴, 50] in 512 samples. The samples are uniform in log(b − b_c), so they cluster densely near b_c where α changes fastest. The table is stored as a 1D float texture (R32F, linear filtering; R16F on GPUs that cannot filter 32-bit floats). Outside its range the shader falls back to the analytic 2/b. At b = 50 the exact α is still about 3% above 2/b, which moves a pixel by well under one pixel at that distance from the hole.

The generator checks itself before writing anything. α·b/2 reaches 1.00015 at b = 10⁴. α matches the three-term weak-field series 2/b + 15π/(16b²) + 16/(3b³) to 4×10⁻⁵ at b = 50. Near b_c the slope dα/d ln(b − b_c) is −1.000, and α matches Bozza's (2002) strong-field limit to 2×10⁻⁶.

![Deflection angle validation](docs/deflection.png)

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
python -m venv .venv
.venv/Scripts/pip install -r tools/requirements.txt   # macOS/Linux: .venv/bin/pip
.venv/Scripts/python tools/gen_deflection_lut.py      # macOS/Linux: .venv/bin/python
# writes public/lut/deflection.bin, public/lut/deflection.json, docs/deflection.png
```

### Deploying to Vercel

The app is a static build (`npm run build` writes to `dist/`, configured in `vercel.json`). The live demo is deployed from the CLI:

```bash
npx vercel login
npx vercel link --project black-hole-ar   # once
npx vercel --prod
```

Pushing to GitHub does not redeploy by itself. To enable that, add GitHub under Vercel account settings → Login Connections, then run `npx vercel git connect`. Vercel serves over HTTPS, so the camera works with no extra configuration.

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

## Results

### Evaluation mode

**Debug → Evaluation** turns on a performance HUD and dashed reference circles at the predicted Einstein ring (blue) and shadow (orange) radii. A **Screenshot** button then saves the frame with the circles and a caption of the current readings. All the screenshots below were saved with that button.

The HUD reports:

- **render**: frames drawn per second.
- **tracking**: hand detections per second, and whether MediaPipe runs on the GPU or the CPU.
- **latency**: an *estimate* of hand-to-lens delay. It adds three terms: camera frame to landmarks (`detect`), the smoothing filter's time constant (58 ms at the default α = 0.25), and one render frame. It is not a measured motion-to-photon time.
- θ_E, R_shadow and the ring radius in device pixels.

### Lens accuracy

The radii were measured from the colour transitions in the rendered image. The source is a four-colour test image. In the lensed image, each quadrant's colour appears inside the ring on the opposite side, so the ring is where the colours flip. Settings: θ_E = 90 px, R_shadow = 45 px, 900 × 600 viewport.

| Quantity | Predicted | Measured |
| --- | --- | --- |
| Einstein ring, weak field | 90 px (= θ_E) | 89.5–91 px |
| Einstein ring, strong field | 104.72 px (root of r = K·α(r/R_px)) | 103.5–105 px |
| Shadow radius | 45 px | 44.75 px |

![Strong-field lens over the four-colour test image](docs/screenshots/quadrants-strong.png)

*Strong field over the four-colour test image, captured at 1280 × 720 with θ_E = 108 px, so the solved ring is at 125.7 px (the table above used θ_E = 90 px). The dashed blue circle is the solved ring radius, which is where the colours flip. The fainter dotted circle is θ_E, for comparison. The orange circle is the shadow edge.*

| Weak field | Strong field |
| --- | --- |
| ![Weak-field lens over a test grid](docs/screenshots/grid-weak.png) | ![Strong-field lens over a test grid](docs/screenshots/grid-strong.png) |

*The same grid at the same θ_E and R_shadow. In strong field the ring moves out from θ_E (108 px) to 125.7 px, and the area just outside the shadow is pulled in much harder. The nested copies near the shadow are mirror-wrap repeats (see [Known limitations](#known-limitations)).*

These are synthetic captures: the "camera" is Chrome's fake capture device, playing a still test image.

### Performance

| Device | Configuration | Render | Tracking | Detect | Est. latency |
| --- | --- | --- | --- | --- | --- |
| Laptop: Ryzen 5 3500U, Radeon Vega 8 (integrated), Chrome 158, Windows 11 | weak field | 50–51 fps | 28–30 Hz (GPU) | 34–37 ms | 112–116 ms |
| | strong field | 48–50 fps | 29–30 Hz (GPU) | 34–37 ms | 111–115 ms |
| | weak field, detect every 2nd frame | 46–48 fps | 14–15 Hz (GPU) | 48–57 ms | 129–138 ms |
| | strong field, detect every 2nd frame | 48–50 fps | 14–16 Hz (GPU) | 44–49 ms | 123–128 ms |
| Same laptop, software rendering (SwiftShader, no GPU) | weak or strong field | 1–1.6 fps | 1–1.6 Hz | 1.6–2.0 s | ≈ 2.6 s |
| Phones (Android, iOS) | — | not yet measured | | | |

How the laptop rows were measured:

- Headless Chrome on the hardware GPU (ANGLE, Direct3D 11), against the live deployment.
- Chrome's fake camera at 1280 × 720 and 30 fps, in a 1280 × 720 viewport at DPR 1.
- Each configuration ran three times, interleaved with the others. Each run had a 6 s warm-up, then 12 one-second HUD readings. The table gives the range of the three medians.
- The SwiftShader row comes from single runs in a 900 × 600 viewport. It shows the worst case when WebGL falls back to software.

How to read the table:

- **Tracking** at about 30 Hz is the fake camera's frame rate, not the limit of the detector.
- **Strong field** costs about the same as weak field. The lookup table adds three texture fetches per pixel: α(b), plus two more for the derivative used by ring emphasis.
- **"Detect every 2nd frame"** did not raise the render rate on this laptop. It halved the tracking rate and added about 10–20 ms of estimated latency, so it stays off by default.
- **The first detection after loading** takes several seconds while MediaPipe initialises on the GPU. The latency figure settles within a few seconds after that.

---

## Known limitations

- Single field of view: rays can only sample what the camera sees, so light from behind the viewer is approximated by mirror-wrapping.
- The inner nested rings next to the shadow are mirror-wrap copies of the scene, not true higher-order images. A real black hole shows higher-order images of the whole sky there, which a single camera cannot supply.
- 2D anchoring only: the lens follows the palm in screen space and has no depth.
- Flat source plane: the whole scene is treated as being at one distance behind the lens.
- No spin: Schwarzschild (non-rotating) only, not Kerr.
- Hand detection runs synchronously on the main thread, in the camera's frame callback. On a slow device it holds back rendering, and under software WebGL it drops the frame rate to about 1 fps (see [Performance](#performance)). Moving detection into a Web Worker would decouple the two.
- Not yet tested on phones, and in particular not on iOS Safari. The iOS requirements in [Technical constraints](#technical-constraints) are implemented but unverified.
- The R16F fallback for GPUs without filterable 32-bit float textures is implemented but has not been exercised on such a device.
- The pinch-to-mass range (`PINCH_RATIO_RANGE` in `src/physics.ts`) is a hand-tuned heuristic and has not been calibrated across users.
- With **no hand → return to centre**, the lens returns to the last point it was dragged to, not the literal screen centre.

---

## Credits

- The physics inspiration and the geodesic approach come from [kavan010/black_hole](https://github.com/kavan010/black_hole) (fork: [Karthik-J-Ramoo/black_hole](https://github.com/Karthik-J-Ramoo/black_hole)). That repository has no license, so **no code is copied from it**. The maths in this project is reimplemented independently from the standard Schwarzschild null-geodesic equations.
- Hand tracking by [MediaPipe](https://developers.google.com/mediapipe) (Apache-2.0).
- R. T. Azuma, "A Survey of Augmented Reality", *Presence* 6(4), 1997.

## License

[MIT](LICENSE)

