import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  LinearFilter,
  RedFormat,
} from 'three';

/** Sidecar written by tools/gen_deflection_lut.py. */
interface LutMeta {
  count: number;
  b_crit: number;
  b_max: number;
  s_min: number;
  s_max: number;
}

export interface DeflectionLut {
  /** α(b) samples, uniform in s = ln(b − b_c), as a count × 1 red-channel texture. */
  texture: DataTexture;
  /** The same samples in float32, for evaluating α(b) on the CPU. */
  data: Float32Array;
  count: number;
  bCrit: number;
  bMax: number;
  sMin: number;
  sMax: number;
}

const BASE = `${import.meta.env.BASE_URL}lut/`;

async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

/**
 * Loads the Schwarzschild deflection table as a linearly filtered 1D texture. R32F is used
 * when the GPU can filter 32-bit floats (OES_texture_float_linear); otherwise the table is
 * uploaded as R16F, which WebGL2 always filters (about 3 significant digits).
 */
export async function loadDeflectionLut(floatLinear: boolean): Promise<DeflectionLut> {
  const meta = (await (await fetchOk(`${BASE}deflection.json`)).json()) as LutMeta;
  const data = new Float32Array(await (await fetchOk(`${BASE}deflection.bin`)).arrayBuffer());
  if (data.length !== meta.count) {
    throw new Error(`deflection.bin has ${data.length} samples, sidecar says ${meta.count}`);
  }

  const texture = floatLinear
    ? new DataTexture(data, meta.count, 1, RedFormat, FloatType)
    : new DataTexture(
        Uint16Array.from(data, (v) => DataUtils.toHalfFloat(v)),
        meta.count,
        1,
        RedFormat,
        HalfFloatType,
      );
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return {
    texture,
    data,
    count: meta.count,
    bCrit: meta.b_crit,
    bMax: meta.b_max,
    sMin: meta.s_min,
    sMax: meta.s_max,
  };
}

/**
 * α(b) evaluated exactly as the shader does: linear interpolation between samples in
 * s = ln(b − b_c), clamped to the table, and the analytic 2/b at or beyond b_max.
 */
export function lutDeflection(lut: DeflectionLut, b: number): number {
  if (b >= lut.bMax) return 2 / b;
  const s = Math.log(Math.max(b - lut.bCrit, 1e-30));
  const x = Math.min(1, Math.max(0, (s - lut.sMin) / (lut.sMax - lut.sMin)));
  const pos = x * (lut.count - 1);
  const i = Math.min(Math.floor(pos), lut.count - 2);
  const f = pos - i;
  const a0 = lut.data[i] ?? 0;
  const a1 = lut.data[i + 1] ?? a0;
  return a0 + f * (a1 - a0);
}
