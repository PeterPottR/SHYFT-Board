/** Pure edit-time maths for the timeline card, all in seconds: snapping, runtime, coverage. No React, no store. */

export interface SectionLike {
  id: string;
  label: string;
  sec: number;
}

/** Anything on a track: a clip or a note. */
export interface SpanLike {
  id: string;
  start: number;
  len: number;
}

/** Half-open time range [start, end). */
export interface TimeRange {
  start: number;
  end: number;
}

export interface SectionRange extends SectionLike, TimeRange {}

export const FPS = 25;

/** Each section's time range, laid end to end from 0. */
export function sectionRanges(sections: readonly SectionLike[]): SectionRange[] {
  let at = 0;
  return sections.map((s) => {
    const start = at;
    at += s.sec;
    return { ...s, start, end: at };
  });
}

/** Rounds to the nearest multiple of `step` seconds (0.5 by default, 1/25 for a frame). Never negative. */
export function snapSec(t: number, step = 0.5): number {
  return Math.max(0, Math.round(t / step) * step);
}

/** 80 → "1:20", 3725 → "1:02:05". */
export function fmtRuntime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "2s", "2.5s". */
export const fmtSec = (s: number) => `${Number.isInteger(s) ? s : Number(s.toFixed(2))}s`;

/** Sorted union of ranges (overlaps and touching ranges merged). */
export function unionRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = ranges.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

export const spanRange = (c: SpanLike): TimeRange => ({ start: c.start, end: c.start + c.len });

export interface Coverage {
  /** Covered seconds inside the range (overlaps counted once). */
  sec: number;
  /** 0–100. */
  pct: number;
  /** Uncovered spans inside the range. */
  gaps: TimeRange[];
}

/** How much of `range` the clips cover: union of clip ranges ∩ range. */
export function coverage(clips: readonly SpanLike[], range: TimeRange): Coverage {
  const span = range.end - range.start;
  const covered = unionRanges(clips.map(spanRange))
    .map((r) => ({ start: Math.max(r.start, range.start), end: Math.min(r.end, range.end) }))
    .filter((r) => r.end > r.start);
  const sec = covered.reduce((n, r) => n + r.end - r.start, 0);
  const gaps: TimeRange[] = [];
  let at = range.start;
  for (const r of covered) {
    if (r.start > at) gaps.push({ start: at, end: r.start });
    at = r.end;
  }
  if (at < range.end) gaps.push({ start: at, end: range.end });
  return { sec, pct: span > 0 ? (sec / span) * 100 : 0, gaps };
}

/** Clips that start inside the range (a clip belongs to the section it starts in). */
export const clipsStartingIn = <C extends SpanLike>(clips: readonly C[], r: TimeRange) =>
  clips.filter((c) => c.start >= r.start && c.start < r.end);

/** Ids of clips that overlap at least one other clip. */
export function overlappingIds(clips: readonly SpanLike[]): Set<string> {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  const out = new Set<string>();
  let maxEnd = -Infinity;
  let maxId = "";
  for (const c of sorted) {
    if (c.start < maxEnd) {
      out.add(c.id);
      out.add(maxId);
    }
    const end = c.start + c.len;
    if (end > maxEnd) {
      maxEnd = end;
      maxId = c.id;
    }
  }
  return out;
}

/** Index of the span under the playhead (latest start wins), or -1. */
export function spanAt(spans: readonly SpanLike[], t: number): number {
  let hit = -1;
  spans.forEach((c, i) => {
    if (t >= c.start && t < c.start + c.len && (hit < 0 || c.start >= spans[hit].start)) hit = i;
  });
  return hit;
}

export const DEFAULT_CLIP_SEC = 2;

/** Clip length for a newly added card: a shot's duration, else 2 s. */
export function defaultClipSec(durationSec: number | undefined): number {
  return typeof durationSec === "number" && durationSec > 0 ? durationSec : DEFAULT_CLIP_SEC;
}

/** Ruler step in seconds so labels stay ≥ `minPx` apart at `pxPerSec`. */
export function rulerStep(pxPerSec: number, minPx = 36): number {
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800].find((s) => s * pxPerSec >= minPx) ?? 3600;
}

/**
 * Timelines saved before the video rework counted in beats/bars at a BPM. Converts that shape to seconds;
 * anything else passes through untouched.
 */
export function fromBeatContent(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  const sections = Array.isArray(r.sections) ? (r.sections as Record<string, unknown>[]) : undefined;
  const clips = Array.isArray(r.clips) ? (r.clips as Record<string, unknown>[]) : undefined;
  const legacy =
    "bpm" in r || sections?.some((s) => typeof s.bars === "number") || clips?.some((k) => typeof k.startBeat === "number");
  if (!legacy) return raw;
  const bpm = typeof r.bpm === "number" && r.bpm > 0 ? r.bpm : 120;
  const perBar = typeof r.beatsPerBar === "number" && r.beatsPerBar > 0 ? r.beatsPerBar : 4;
  const sec = (beats: number) => Math.round(((beats * 60) / bpm) * 100) / 100;
  const rest = { ...r };
  delete rest.bpm;
  delete rest.beatsPerBar;
  return {
    ...rest,
    ...(sections && {
      sections: sections.map(({ bars, ...s }) => ({ ...s, sec: s.sec ?? sec((typeof bars === "number" ? bars : 1) * perBar) })),
    }),
    ...(clips && {
      clips: clips.map(({ startBeat, lenBeats, ...k }) => ({
        ...k,
        start: k.start ?? sec(typeof startBeat === "number" ? startBeat : 0),
        len: k.len ?? sec(typeof lenBeats === "number" ? lenBeats : perBar),
      })),
    }),
  };
}
