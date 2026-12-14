"""Generate the strong-field deflection lookup table alpha(b) for a Schwarzschild black hole.

All lengths are in units of the Schwarzschild radius r_s. For a photon with impact
parameter b > b_c = 3*sqrt(3)/2, the orbit equation (du/dphi)^2 = 1/b^2 - u^2 (1 - u),
with u = 1/r, gives the total deflection

    alpha(b) = 2 * integral_0^u0 du / sqrt(1/b^2 - u^2 (1 - u)) - pi,

where the turning point u0 is the smallest positive root of u0^2 (1 - u0) = 1/b^2.

The integrand has an inverse-square-root singularity at u0. Writing
g(u) = u^2 (1 - u), the radicand factors exactly as

    g(u0) - g(u) = (u0 - u) * h(u),   h(u) = u0 + u - (u0^2 + u0 u + u^2),

and the substitution u = u0 (1 - t^2) cancels the singular factor:

    integral_0^u0 ... du = integral_0^1 2 sqrt(u0) / sqrt(h(u)) dt.

That integrand is smooth on [0, 1] for every b > b_c, so scipy.integrate.quad converges to
near machine precision. Computing h in factored form also avoids the cancellation that
1/b^2 - g(u) suffers near the turning point.

Outputs:
    public/lut/deflection.bin   float32 little-endian alpha values, `count` samples
    public/lut/deflection.json  sidecar: b range, sampling scheme, count
    docs/deflection.png         validation plot

Run from the repository root:  python tools/gen_deflection_lut.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib
import matplotlib.ticker

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy.integrate import quad  # noqa: E402
from scipy.optimize import brentq  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LUT_DIR = ROOT / "public" / "lut"
DOCS_DIR = ROOT / "docs"

B_CRIT = 3.0 * math.sqrt(3.0) / 2.0  # critical impact parameter (photon sphere at r = 1.5)
B_MAX = 50.0  # beyond this the shader uses the analytic weak-field limit 2/b
EPS = 1e-4  # first sample at b = B_CRIT + EPS
COUNT = 512  # samples, uniform in s = ln(b - B_CRIT)


def turning_point(b: float) -> float:
    """Smallest positive root u0 of u^2 (1 - u) = 1/b^2.

    g(u) = u^2 (1 - u) rises from 0 to its maximum 4/27 at u = 2/3, and 1/b^2 < 4/27 for
    b > b_c, so the root in (0, 2/3) is bracketed and unique.
    """
    target = 1.0 / (b * b)
    return brentq(lambda u: u * u * (1.0 - u) - target, 0.0, 2.0 / 3.0, xtol=1e-16, rtol=1e-15)


def deflection(b: float) -> float:
    """Exact Schwarzschild light deflection alpha(b) in radians (b in units of r_s)."""
    if b <= B_CRIT:
        raise ValueError(f"b = {b} is captured (b_c = {B_CRIT})")
    u0 = turning_point(b)
    sqrt_u0 = math.sqrt(u0)

    def integrand(t: float) -> float:
        u = u0 * (1.0 - t * t)
        h = u0 + u - (u0 * u0 + u0 * u + u * u)
        return 2.0 * sqrt_u0 / math.sqrt(h)

    # Near b_c the integrand peaks sharply at t = 0 with width ~ sqrt(h(u0)); telling quad
    # where that scale is keeps it accurate there.
    h0 = u0 * (2.0 - 3.0 * u0)
    width = min(0.5, math.sqrt(max(h0, 1e-300)))
    integral, _ = quad(integrand, 0.0, 1.0, points=[width], epsabs=1e-14, epsrel=1e-12, limit=500)
    return 2.0 * integral - math.pi


def weak_field_series(b: np.ndarray) -> np.ndarray:
    """Post-post-Newtonian expansion 4M/b + 15 pi M^2 / (4 b^2) + 128 M^3 / (3 b^3), M = 1/2."""
    return 2.0 / b + 15.0 * math.pi / (16.0 * b**2) + 16.0 / (3.0 * b**3)


def strong_field_limit(b: np.ndarray) -> np.ndarray:
    """Bozza (2002) logarithmic limit: -ln(b/b_c - 1) + ln(216 (7 - 4 sqrt 3)) - pi."""
    return -np.log(b / B_CRIT - 1.0) + math.log(216.0 * (7.0 - 4.0 * math.sqrt(3.0))) - math.pi


def validate() -> dict[str, float]:
    """Checks the solver against the known limits; raises AssertionError on failure."""
    report: dict[str, float] = {}

    # Large b: alpha -> 2/b, with the next terms of the series accounting for the rest.
    for b in (50.0, 1e3, 1e4):
        a = deflection(b)
        report[f"alpha*b/2 at b={b:g}"] = a * b / 2.0
        report[f"rel err vs series at b={b:g}"] = abs(a / weak_field_series(np.array(b)) - 1.0)
    assert abs(report["alpha*b/2 at b=10000"] - 1.0) < 1e-3, "alpha does not approach 2/b"
    for b in (50.0, 1e3, 1e4):
        assert report[f"rel err vs series at b={b:g}"] < 1e-4, f"series mismatch at b={b}"

    # Near b_c: alpha diverges like -ln(b - b_c), i.e. d alpha / d ln(b - b_c) -> -1.
    d1, d2 = 1e-6, 1e-7
    slope = (deflection(B_CRIT + d2) - deflection(B_CRIT + d1)) / math.log(d2 / d1)
    report["d alpha / d ln(b - b_c) near b_c"] = slope
    assert abs(slope + 1.0) < 1e-3, "no logarithmic divergence at b_c"
    near = B_CRIT + 1e-6
    report["abs err vs Bozza at b_c+1e-6"] = abs(deflection(near) - strong_field_limit(np.array(near)))
    assert report["abs err vs Bozza at b_c+1e-6"] < 1e-3, "strong-field limit mismatch"
    return report


def main() -> None:
    report = validate()
    for key, value in report.items():
        print(f"  {key:40s} {value:.6g}")

    s = np.linspace(math.log(EPS), math.log(B_MAX - B_CRIT), COUNT)
    b = B_CRIT + np.exp(s)
    alpha = np.array([deflection(float(x)) for x in b])
    assert np.all(np.diff(alpha) < 0), "alpha(b) must decrease monotonically"

    LUT_DIR.mkdir(parents=True, exist_ok=True)
    alpha.astype("<f4").tofile(LUT_DIR / "deflection.bin")
    meta = {
        "quantity": "Schwarzschild light deflection alpha(b) in radians",
        "units": "b in Schwarzschild radii r_s",
        "format": "float32 little-endian, one value per sample",
        "count": COUNT,
        "b_crit": B_CRIT,
        "b_min": float(b[0]),
        "b_max": float(b[-1]),
        "sampling": "uniform in s = ln(b - b_crit)",
        "s_min": float(s[0]),
        "s_max": float(s[-1]),
        "fallback": "alpha = 2/b for b >= b_max",
    }
    (LUT_DIR / "deflection.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {COUNT} samples, alpha in [{alpha[-1]:.5f}, {alpha[0]:.4f}] rad")

    plot(b, alpha)


def plot(b: np.ndarray, alpha: np.ndarray) -> None:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.2), constrained_layout=True)

    x = b - B_CRIT
    ax1.loglog(x, alpha, lw=2.2, label=r"exact $\alpha(b)$ (LUT)")
    ax1.loglog(x, 2.0 / b, "--", label=r"weak field $2/b$")
    ax1.loglog(x, strong_field_limit(b), ":", lw=2, label="strong-field log limit (Bozza 2002)")
    ax1.set_xlabel(r"$b - b_c$  [$r_s$]")
    ax1.set_ylabel(r"$\alpha$  [rad]")
    ax1.set_title(r"Schwarzschild deflection, $b_c = 3\sqrt{3}/2$")
    ax1.grid(True, which="both", alpha=0.3)
    ax1.legend()

    # Extend past the table to show the approach to 2/b at large b.
    b_far = np.logspace(math.log10(B_MAX), 4, 40)[1:]
    bb = np.concatenate([b, b_far])
    aa = np.concatenate([alpha, [deflection(float(x)) for x in b_far]])
    ax2.loglog(bb, np.abs(aa * bb / 2.0 - 1.0), label=r"$|\alpha / (2/b) - 1|$")
    ax2.loglog(bb, np.abs(aa / weak_field_series(bb) - 1.0), label=r"$|\alpha$ / series $- 1|$, 3 terms")
    ax2.axvline(B_MAX, color="grey", lw=1, ls="--")
    ax2.text(B_MAX * 1.15, 1.0, "end of LUT\n(shader uses 2/b)", fontsize=8, color="grey")
    ax2.xaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
    ax2.set_xlabel(r"$b$  [$r_s$]")
    ax2.set_ylabel("relative difference")
    ax2.set_title("Convergence to the weak-field limit")
    ax2.grid(True, which="both", alpha=0.3)
    ax2.legend()

    fig.savefig(DOCS_DIR / "deflection.png", dpi=130)
    print(f"wrote {DOCS_DIR / 'deflection.png'}")


if __name__ == "__main__":
    main()
