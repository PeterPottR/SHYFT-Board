/** Pure song-time maths for the timeline card: beat grid, snapping, runtime and coverage. No React, no store. */

export interface SectionLike {
  id: string;
  label: string;
  bars: number;
}

export interface ClipLike {
  id: string;
  startBeat: number;
  lenBeats: number;
}

/** Half-open beat range [start, end). */
export interface BeatRange {
  start: number;
  end: number;
}

export interface SectionRange extends SectionLike, BeatRange {}

/** Each section's beat range, laid end to end from beat 0. */
export function sectionRanges(sections: readonly SectionLike[], beatsPerBar: number): SectionRange[] {
  let at = 0;
  return sections.map((s) => {
    const start = at;
    at += s.bars * beatsPerBar;
    return { ...s, start, end: at };
  });
}

/** Rounds to the nearest multiple of `step` beats (1 = beat, 0.25 = sixteenth in 4/4). Never negative. */
export function snapBeat(beat: number, step = 1): number {
  return Math.max(0, Math.round(beat / step) * step);
}

export const beatsToSec = (beats: number, bpm: number) => (beats * 60) / bpm;
export const secToBeats = (sec: number, bpm: number) => (sec * bpm) / 60;

/** 80 → "1:20", 3725 → "1:02:05". */
export function fmtRuntime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Sorted union of ranges (overlaps and touching ranges merged). */
export function unionRanges(ranges: readonly BeatRange[]): BeatRange[] {
  const sorted = ranges.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
  const out: BeatRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

const clipRange = (c: ClipLike): BeatRange => ({ start: c.startBeat, end: c.startBeat + c.lenBeats });

export interface Coverage {
  /** Covered beats inside the range (overlaps counted once). */
  beats: number;
  /** 0–100. */
  pct: number;
  /** Uncovered spans inside the range. */
  gaps: BeatRange[];
}

/** How much of `range` the clips cover: union of clip ranges ∩ range. */
export function coverage(clips: readonly ClipLike[], range: BeatRange): Coverage {
  const span = range.end - range.start;
  const covered = unionRanges(clips.map(clipRange))
    .map((r) => ({ start: Math.max(r.start, range.start), end: Math.min(r.end, range.end) }))
    .filter((r) => r.end > r.start);
  const beats = covered.reduce((n, r) => n + r.end - r.start, 0);
  const gaps: BeatRange[] = [];
  let at = range.start;
  for (const r of covered) {
    if (r.start > at) gaps.push({ start: at, end: r.start });
    at = r.end;
  }
  if (at < range.end) gaps.push({ start: at, end: range.end });
  return { beats, pct: span > 0 ? (beats / span) * 100 : 0, gaps };
}

/** Clips that start inside the range (a clip belongs to the section it starts in). */
export const clipsStartingIn = <C extends ClipLike>(clips: readonly C[], r: BeatRange) =>
  clips.filter((c) => c.startBeat >= r.start && c.startBeat < r.end);

/** Ids of clips that overlap at least one other clip. */
export function overlappingIds(clips: readonly ClipLike[]): Set<string> {
  const sorted = [...clips].sort((a, b) => a.startBeat - b.startBeat);
  const out = new Set<string>();
  let maxEnd = -Infinity;
  let maxId = "";
  for (const c of sorted) {
    if (c.startBeat < maxEnd) {
      out.add(c.id);
      out.add(maxId);
    }
    const end = c.startBeat + c.lenBeats;
    if (end > maxEnd) {
      maxEnd = end;
      maxId = c.id;
    }
  }
  return out;
}

/** Index of the clip under the playhead (latest start wins), or -1. */
export function clipAt(clips: readonly ClipLike[], beat: number): number {
  let hit = -1;
  clips.forEach((c, i) => {
    if (beat >= c.startBeat && beat < c.startBeat + c.lenBeats && (hit < 0 || c.startBeat >= clips[hit].startBeat)) hit = i;
  });
  return hit;
}

const TAP_RESET_MS = 2000;
const TAP_WINDOW = 8;

/** Adds a tap (ms timestamp) to the history; a pause over 2 s starts a new tap run. */
export function pushTap(taps: readonly number[], now: number): number[] {
  const last = taps[taps.length - 1];
  return last !== undefined && now - last <= TAP_RESET_MS ? [...taps, now].slice(-(TAP_WINDOW + 1)) : [now];
}

/** BPM from tap timestamps: mean of the last ≤ 8 intervals, rounded to 0.5; null until two taps. */
export function tapTempo(taps: readonly number[]): number | null {
  let run = taps.length - 1;
  while (run > 0 && taps[run] - taps[run - 1] <= TAP_RESET_MS) run--;
  const recent = taps.slice(run).slice(-(TAP_WINDOW + 1));
  if (recent.length < 2) return null;
  const mean = (recent[recent.length - 1] - recent[0]) / (recent.length - 1);
  return Math.round((60000 / mean) * 2) / 2;
}

/** Clip length for a newly added card: a shot's duration on the beat grid, else one bar. */
export function defaultClipBeats(durationSec: number | undefined, bpm: number, beatsPerBar: number): number {
  if (typeof durationSec === "number" && durationSec > 0) return Math.max(1, Math.round(secToBeats(durationSec, bpm)));
  return beatsPerBar;
}
