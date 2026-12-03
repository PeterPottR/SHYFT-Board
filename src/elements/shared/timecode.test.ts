import { describe, expect, it } from "vitest";
import { fmtTimecode } from "./timecode";

describe("fmtTimecode", () => {
  it("formats HH:MM:SS:FF at 25 fps", () => {
    expect(fmtTimecode(0)).toBe("00:00:00:00");
    expect(fmtTimecode(80)).toBe("00:01:20:00");
    expect(fmtTimecode(72.32)).toBe("00:01:12:08");
    expect(fmtTimecode(3661.96)).toBe("01:01:01:24");
  });
  it("honours fps and clamps bad input", () => {
    expect(fmtTimecode(1.5, 24)).toBe("00:00:01:12");
    expect(fmtTimecode(-3)).toBe("00:00:00:00");
    expect(fmtTimecode(Number.NaN)).toBe("00:00:00:00");
  });
});
