import { describe, expect, it } from "vitest";
import {
  coverage,
  defaultClipSec,
  fmtRuntime,
  overlappingIds,
  rulerStep,
  sectionRanges,
  snapSec,
  spanAt,
} from "./timing";
import { TimelineContent, totalSec } from "./model";

const span = (id: string, start: number, len: number) => ({ id, start, len });

describe("timeline timing", () => {
  it("default edit: five story beats, 1:00 in total", () => {
    const c = TimelineContent.parse({});
    expect(sectionRanges(c.sections).map((r) => [r.label, r.start, r.end])).toEqual([
      ["Hook", 0, 5],
      ["Setup", 5, 20],
      ["Build", 20, 40],
      ["Payoff", 40, 55],
      ["End card", 55, 60],
    ]);
    expect(fmtRuntime(totalSec(c))).toBe("1:00");
    expect(c.notes).toEqual([]);
    expect(fmtRuntime(3725)).toBe("1:02:05");
  });

  it("snaps to half seconds or to a 25 fps frame, never below zero", () => {
    expect(snapSec(2.2)).toBe(2);
    expect(snapSec(2.3)).toBe(2.5);
    expect(snapSec(1.03, 1 / 25)).toBeCloseTo(1.04);
    expect(snapSec(-1.2)).toBe(0);
  });

  it("a half-covered section reports 50 % with one gap", () => {
    const cov = coverage([span("a", 0, 5)], { start: 0, end: 10 });
    expect(cov.pct).toBe(50);
    expect(cov.gaps).toEqual([{ start: 5, end: 10 }]);
  });

  it("overlapping clips are not double-counted; clips outside the range are clipped", () => {
    const cov = coverage([span("a", 0, 8), span("b", 4, 8), span("c", 14, 10)], { start: 0, end: 16 });
    expect(cov.sec).toBe(14);
    expect(cov.gaps).toEqual([{ start: 12, end: 14 }]);
    expect(coverage([], { start: 4, end: 8 }).pct).toBe(0);
  });

  it("flags overlapping clips only", () => {
    expect([...overlappingIds([span("a", 0, 4), span("b", 3, 2), span("c", 8, 2), span("d", 10, 1)])].sort()).toEqual(["a", "b"]);
  });

  it("finds the span under the playhead", () => {
    const spans = [span("a", 0, 2), span("b", 2, 2)];
    expect(spanAt(spans, 1.9)).toBe(0);
    expect(spanAt(spans, 2)).toBe(1);
    expect(spanAt(spans, 9)).toBe(-1);
  });

  it("clip length: a shot's duration, otherwise 2 s; ruler labels stay apart", () => {
    expect(defaultClipSec(3)).toBe(3);
    expect(defaultClipSec(undefined)).toBe(2);
    expect(defaultClipSec(0)).toBe(2);
    expect(rulerStep(928 / 60)).toBe(5); // default card: 15.5 px/s → a label every 5 s
    expect(rulerStep(100)).toBe(1);
  });

  it("converts timelines saved in beats (old music version) to seconds", () => {
    const c = TimelineContent.parse({
      title: "Track",
      bpm: 120,
      beatsPerBar: 4,
      sections: [{ id: "s1", label: "Intro", bars: 4 }],
      clips: [{ id: "c1", elementId: "n1", startBeat: 8, lenBeats: 4 }],
    });
    expect(c.sections).toEqual([{ id: "s1", label: "Intro", sec: 8 }]);
    expect(c.clips).toEqual([{ id: "c1", elementId: "n1", start: 4, len: 2 }]);
    expect(c).not.toHaveProperty("bpm");
    // Clips in beats without a tempo assume 120 BPM.
    expect(TimelineContent.parse({ clips: [{ id: "c", elementId: "n", startBeat: 0, lenBeats: 8 }] }).clips[0].len).toBe(4);
  });
});
