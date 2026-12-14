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
    count: meta.count,
    bCrit: meta.b_crit,
    bMax: meta.b_max,
    sMin: meta.s_min,
    sMax: meta.s_max,
  };
}
