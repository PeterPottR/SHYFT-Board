import { describe, expect, it } from "vitest";
import { TEXT_COLORS } from "./colors";

// oklch → linear sRGB (Björn Ottosson), enough to check WCAG contrast against the theme tokens.
function oklchLum(L: number, C: number, h: number) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}
function hexLum(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

describe("TEXT_COLORS", () => {
  it("every text colour has ≥4.5:1 contrast on the card and on the canvas", () => {
    const card = oklchLum(0.205, 0.006, 22);
    const canvas = oklchLum(0.135, 0.004, 22);
    for (const hex of Object.values(TEXT_COLORS)) {
      expect(contrast(hexLum(hex), card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hexLum(hex), canvas)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
