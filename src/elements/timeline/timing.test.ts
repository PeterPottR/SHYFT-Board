import { describe, expect, it } from "vitest";
import {
  beatsToSec,
  clipAt,
  coverage,
  defaultClipBeats,
  fmtRuntime,
  overlappingIds,
  pushTap,
  sectionRanges,
  snapBeat,
  tapTempo,
} from "./timing";
import { TimelineContent } from "./model";

const clip = (id: string, startBeat: number, lenBeats: number) => ({ id, startBeat, lenBeats });

describe("timeline timing", () => {
  it("default song: 40 bars of 4/4 at 120 BPM run 1:20, 2:40 at 60 BPM", () => {
    const c = TimelineContent.parse({});
    const ranges = sectionRanges(c.sections, c.beatsPerBar);
    expect(ranges.map((r) => r.end - r.start)).toEqual([16, 32, 32, 32, 32, 16]);
    const beats = ranges[ranges.length - 1].end;
    expect(fmtRuntime(beatsToSec(beats, 120))).toBe("1:20");
    expect(fmtRuntime(beatsToSec(beats, 60))).toBe("2:40");
    expect(fmtRuntime(3725)).toBe("1:02:05");
  });

  it("snaps to the beat or a quarter beat, never below zero", () => {
    expect(snapBeat(2.4)).toBe(2);
    expect(snapBeat(2.6)).toBe(3);
    expect(snapBeat(2.4, 0.25)).toBe(2.5);
    expect(snapBeat(-1.2)).toBe(0);
  });

  it("a half-covered section reports 50 % with one gap", () => {
    const cov = coverage([clip("a", 0, 8)], { start: 0, end: 16 });
    expect(cov.pct).toBe(50);
    expect(cov.gaps).toEqual([{ start: 8, end: 16 }]);
  });

  it("overlapping clips are not double-counted; clips outside the range are clipped", () => {
    const cov = coverage([clip("a", 0, 8), clip("b", 4, 8), clip("c", 14, 10)], { start: 0, end: 16 });
    expect(cov.beats).toBe(14);
    expect(cov.gaps).toEqual([{ start: 12, end: 14 }]);
    expect(coverage([], { start: 4, end: 8 }).pct).toBe(0);
  });

  it("flags overlapping clips only", () => {
    expect([...overlappingIds([clip("a", 0, 4), clip("b", 3, 2), clip("c", 8, 2), clip("d", 10, 1)])].sort()).toEqual(["a", "b"]);
  });

  it("finds the clip under the playhead", () => {
    const clips = [clip("a", 0, 4), clip("b", 4, 4)];
    expect(clipAt(clips, 3.9)).toBe(0);
    expect(clipAt(clips, 4)).toBe(1);
    expect(clipAt(clips, 9)).toBe(-1);
  });

  it("taps every 500 ms give 120 BPM; a 2 s pause starts over", () => {
    let taps: number[] = [];
    for (let t = 0; t <= 2000; t += 500) taps = pushTap(taps, t);
    expect(tapTempo(taps)).toBe(120);
    taps = pushTap(taps, 5000);
    expect(tapTempo(taps)).toBeNull();
    taps = pushTap(taps, 5400); // 150 BPM
    expect(tapTempo(taps)).toBe(150);
    expect(tapTempo([0, 600, 1300])).toBe(92.5); // mean 650 ms → 92.3 → 92.5
  });

  it("clip length: a shot's duration on the grid, otherwise one bar", () => {
    expect(defaultClipBeats(3, 120, 4)).toBe(6);
    expect(defaultClipBeats(0.1, 120, 4)).toBe(1);
    expect(defaultClipBeats(undefined, 120, 3)).toBe(3);
  });
});
