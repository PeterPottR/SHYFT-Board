import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Reads the :root tokens straight from globals.css so a token edit cannot silently break contrast.
const css = readFileSync(join(__dirname, "globals.css"), "utf8");
function token(name: string): number {
  const m = css.match(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`));
  if (!m) throw new Error(`token --${name} is not an oklch() literal`);
  const [L, C, h] = m.slice(1).map(Number);
  // oklch → linear sRGB (Björn Ottosson), clamped to the gamut, then relative luminance.
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const r = clamp(4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}
const ratio = (fg: string, bg: string) => {
  const [x, y] = [token(fg), token(bg)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("theme tokens (WCAG)", () => {
  it("small red text (accent) clears 4.5:1 on every surface", () => {
    for (const bg of ["bg", "bg-elev", "bg-elev-2"]) expect(ratio("accent", bg)).toBeGreaterThanOrEqual(4.5);
  });
  it("text tiers clear 4.5:1 on cards", () => {
    for (const fg of ["fg", "fg-muted", "fg-faint", "night", "golden", "blue-hour", "warn"])
      expect(ratio(fg, "bg-elev")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("fg-faint", "bg-elev-2")).toBeGreaterThanOrEqual(4.5);
  });
  it("input boundaries clear 3:1 (1.4.11)", () => {
    expect(ratio("border-input", "bg-elev")).toBeGreaterThanOrEqual(3);
    expect(ratio("border-input", "bg-elev-2")).toBeGreaterThanOrEqual(3);
  });
});
