import { describe, expect, it } from "vitest";
import { timecode } from "./timecode";

describe("timecode", () => {
  it("formats HH:MM:SS:FF at 25 fps", () => {
    expect(timecode(0)).toBe("00:00:00:00");
    expect(timecode(72_320)).toBe("00:01:12:08");
    expect(timecode(3_600_000 + 40)).toBe("01:00:00:01");
    expect(timecode(-5)).toBe("00:00:00:00");
  });
});
