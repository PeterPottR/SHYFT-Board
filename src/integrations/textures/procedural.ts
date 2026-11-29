/**
 * "Studio" textures generated in the browser (no third-party assets). Deterministic: same id → same pixels.
 * Coordinates are normalised to the image height, so a 320px thumbnail previews the 1600px original.
 */

export interface StudioTexture {
  id: string;
  label: string;
}

export const STUDIO_TEXTURES: StudioTexture[] = [
  { id: "studio-charcoal", label: "Charcoal grain" },
  { id: "studio-paper", label: "Warm paper" },
  { id: "studio-concrete", label: "Concrete" },
  { id: "studio-linen", label: "Linen weave" },
  { id: "studio-golden", label: "Golden hour" },
  { id: "studio-bluehour", label: "Blue hour" },
  { id: "studio-halation", label: "Red halation" },
  { id: "studio-smoke", label: "Smoke" },
];

type Rgb = [number, number, number];

function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fractal value noise in 0..1. */
function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x, y, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 3.1;
  }
  return sum / norm;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const warmGrey = (v: number): Rgb => [v * 1.03, v, v * 0.96];

interface Generator {
  grain: number;
  /** u, v: position in image-height units; h: output height in px (lets fine detail avoid aliasing in thumbs). */
  pixel(u: number, v: number, h: number): Rgb;
}

const GLOWS: [number, number, number][] = [
  [0.32, 0.38, 0.42],
  [1.25, 0.72, 0.34],
  [0.95, 0.12, 0.22],
];

const GENERATORS: Record<string, Generator> = {
  "studio-charcoal": {
    grain: 16,
    pixel: (u, v) => warmGrey(20 + 12 * fbm(u * 2.5, v * 2.5, 5, 1)),
  },
  "studio-paper": {
    grain: 7,
    pixel(u, v) {
      const base = 176 + 16 * fbm(u * 3, v * 3, 5, 2);
      // Fibres: ridged noise stretched along two crossing directions.
      const ridge = (x: number, y: number, s: number) => Math.pow(1 - Math.abs(2 * noise(x, y, s) - 1), 10);
      const a = ridge((u + v * 0.5) * 6, (v - u * 0.5) * 70, 3);
      const b = ridge((u - v * 0.4) * 5, (v + u * 0.4) * 55, 4);
      const f = base - 22 * a - 14 * b;
      return [f * 1.06, f * 1.0, f * 0.9];
    },
  },
  "studio-concrete": {
    grain: 12,
    pixel(u, v) {
      let c = 112 + 34 * (fbm(u * 7, v * 7, 6, 5) - 0.5) + 22 * (fbm(u * 1.4, v * 1.4, 3, 6) - 0.5);
      const pit = noise(u * 140, v * 140, 7);
      if (pit > 0.86) c -= (pit - 0.86) * 260;
      return [c * 1.01, c, c * 0.97];
    },
  },
  "studio-linen": {
    grain: 8,
    pixel(u, v, h) {
      const k = Math.min(120, h / 4); // threads per image height
      const wx = 0.5 + 0.5 * Math.cos(2 * Math.PI * u * k);
      const wy = 0.5 + 0.5 * Math.cos(2 * Math.PI * v * k);
      const slubX = noise(Math.floor(u * k) * 0.37, v * 3, 8);
      const slubY = noise(Math.floor(v * k) * 0.41, u * 3, 9);
      const over = (Math.floor(u * k) + Math.floor(v * k)) % 2 === 0;
      const t = over ? wx * (0.7 + 0.3 * slubX) : wy * (0.7 + 0.3 * slubY);
      const c = 118 + 26 * t + 14 * (fbm(u * 2, v * 2, 3, 10) - 0.5);
      return [c * 1.04, c, c * 0.9];
    },
  },
  "studio-golden": {
    grain: 10,
    pixel(u, v) {
      const dx = u - 1.42;
      const dy = v - 0.12;
      const glow = Math.exp(-(dx * dx + dy * dy) * 1.6) + 0.06 * (fbm(u * 1.5, v * 1.5, 4, 11) - 0.5);
      const g = clamp01(glow);
      const dark: Rgb = [16, 10, 8];
      const amber: Rgb = [178, 92, 34];
      const hot: Rgb = [236, 170, 96];
      return g < 0.7 ? mix(dark, amber, Math.pow(g / 0.7, 1.6)) : mix(amber, hot, (g - 0.7) / 0.3);
    },
  },
  "studio-bluehour": {
    grain: 9,
    pixel(u, v) {
      const haze = 0.05 * (fbm(u * 1.8, v * 4, 4, 12) - 0.5);
      const t = clamp01(v + haze);
      const top: Rgb = [7, 10, 24];
      const mid: Rgb = [22, 38, 74];
      const horizon: Rgb = [78, 92, 132];
      const ground: Rgb = [9, 10, 16];
      if (t < 0.6) return mix(top, mid, t / 0.6);
      if (t < 0.78) return mix(mid, horizon, Math.pow((t - 0.6) / 0.18, 2));
      return mix(horizon, ground, clamp01((t - 0.78) / 0.06));
    },
  },
  "studio-halation": {
    grain: 10,
    pixel(u, v) {
      let r = 8;
      let g = 6;
      let b = 6;
      for (const [cx, cy, rad] of GLOWS) {
        const d2 = ((u - cx) ** 2 + (v - cy) ** 2) / (rad * rad);
        const halo = Math.exp(-d2 * 1.4);
        const core = Math.exp(-d2 * 9);
        r += 150 * halo + 90 * core;
        g += 6 * halo + 60 * core;
        b += 18 * halo + 26 * core;
      }
      const n = 0.85 + 0.3 * fbm(u * 2, v * 2, 3, 13);
      return [r * n, g * n, b * n];
    },
  },
  "studio-smoke": {
    grain: 10,
    pixel(u, v) {
      const q = fbm(u * 1.6, v * 1.6, 4, 14);
      const r = fbm(u * 1.6 + 3.5 * q, v * 1.6 + 3.5 * q + 1.7, 4, 15);
      const s = fbm(u * 1.6 + 3 * r + 0.4, v * 1.6 + 3 * r, 5, 16);
      const c = 10 + 92 * Math.pow(s, 1.8);
      return [c * 0.98, c, c * 1.04];
    },
  },
};

/** RGBA pixels for a studio texture. Throws for unknown ids. */
export function renderTexturePixels(id: string, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const gen = GENERATORS[id];
  if (!gen) throw new Error(`Unknown studio texture "${id}"`);
  const out = new Uint8ClampedArray(w * h * 4);
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const [r, g, b] = gen.pixel(x / h, y / h, h);
      const grain = (hash(x, y, 99) - 0.5) * gen.grain;
      out[i] = r + grain;
      out[i + 1] = g + grain;
      out[i + 2] = b + grain;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Encodes a studio texture as a WebP blob (default 1600×1000). */
export async function generateTexture(id: string, w = 1600, h = 1000): Promise<Blob> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.putImageData(new ImageData(renderTexturePixels(id, w, h), w, h), 0, 0);
  return canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
}

const thumbs = new Map<string, Promise<string>>();

/** Lazily generated, cached 320×200 preview as an object URL. */
export function studioThumbUrl(id: string): Promise<string> {
  let p = thumbs.get(id);
  if (!p) {
    p = generateTexture(id, 320, 200).then((b) => URL.createObjectURL(b));
    thumbs.set(id, p);
  }
  return p;
}
