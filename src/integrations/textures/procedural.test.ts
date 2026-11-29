import { describe, expect, it } from "vitest";
import { renderTexturePixels, STUDIO_TEXTURES } from "./procedural";

describe("studio textures", () => {
  it("every texture renders deterministic, opaque pixels", () => {
    for (const { id } of STUDIO_TEXTURES) {
      const a = renderTexturePixels(id, 40, 25);
      expect(a.length).toBe(40 * 25 * 4);
      expect(a[3]).toBe(255);
      expect(renderTexturePixels(id, 40, 25)).toEqual(a);
    }
    expect(() => renderTexturePixels("nope", 2, 2)).toThrow();
  });
});
