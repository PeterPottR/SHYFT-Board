"use client";

import { nanoid } from "nanoid";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useShallow } from "zustand/react/shallow";
import { elementCommands } from "@/core/commands";
import type { ElementRecord } from "@/core/board/records";
import { useCanvas, useZoomAbove } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import { getWorkspace, useDoc } from "@/state/workspace";
import type { ElementRenderProps } from "../registry";
import { elementRegistry } from "../registry";
import { TAG_COLORS } from "../shared/colors";
import { inputBorder } from "../shared/CardForm";
import { FilmCardHeader } from "../shared/FilmCardHeader";
import { fmtTimecode } from "../shared/timecode";
import { TimelineContent, totalBeats, type TimelineClip, type TimelineSection } from "./model";
import { usePlayback } from "./playback";
import {
  beatsToSec,
  clipAt,
  clipsStartingIn,
  coverage,
  defaultClipBeats,
  fmtRuntime,
  overlappingIds,
  pushTap,
  sectionRanges,
  snapBeat,
  tapTempo,
  unionRanges,
} from "./timing";

const cmd = elementCommands(() => undefined);

// ---------- presentation helpers ----------

const SECTION_HUES: [RegExp, string][] = [
  [/^intro|^outro|^tag/, TAG_COLORS.teal],
  [/^verse/, TAG_COLORS.blue],
  [/^pre/, TAG_COLORS.purple],
  [/^chorus|^hook|^refrain/, TAG_COLORS.orange],
  [/^drop/, TAG_COLORS.pink],
  [/^bridge|^middle/, TAG_COLORS.yellow],
  [/^break|^inst|^solo/, TAG_COLORS.green],
];
const FALLBACK_HUES = [TAG_COLORS.blue, TAG_COLORS.purple, TAG_COLORS.pink, TAG_COLORS.green, TAG_COLORS.yellow];

/** Same label kind → same colour, so every chorus reads as a chorus at a glance. */
export function sectionColor(label: string): string {
  const key = label.trim().toLowerCase();
  for (const [re, c] of SECTION_HUES) if (re.test(key)) return c;
  let h = 0;
  for (const ch of key.replace(/[\d\s]+$/, "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK_HUES[h % FALLBACK_HUES.length];
}

/** "#12 CU 35" for shot frames (duck-typed), else the card's own text, else its type label. */
function clipLabel(el: ElementRecord | undefined): string {
  if (!el) return "Missing card";
  const k = (el.content ?? {}) as Record<string, unknown>;
  if (el.type === "shot-frame") {
    return [k.number != null ? `#${String(k.number)}` : null, k.size, typeof k.lensMm === "number" ? k.lensMm : null]
      .filter((x) => x != null && x !== "")
      .join(" ");
  }
  const handler = elementRegistry.find(el.type)?.handler;
  const text = handler?.plainText(el).trim().split("\n")[0];
  return text || handler?.label || el.type;
}

const shotDuration = (el: ElementRecord | undefined) => {
  const d = el?.type === "shot-frame" ? (el.content as { durationSec?: unknown }).durationSec : undefined;
  return typeof d === "number" ? d : undefined;
};
const shotSize = (el: ElementRecord | undefined) => {
  const s = el?.type === "shot-frame" ? (el.content as { size?: unknown }).size : undefined;
  return typeof s === "string" ? s : undefined;
};

const pct = (beat: number, total: number) => `${(beat / total) * 100}%`;

// ---------- view ----------

interface ClipDrag {
  id: string;
  startBeat: number;
  lenBeats: number;
}

/** Song structure on a BPM grid with board cards as beat-snapped clips; coverage per section, playhead, metronome. */
export function TimelineView({ element, lod, editing }: ElementRenderProps) {
  const rt = useCanvas();
  const { readOnly } = rt;
  // Snapshots and imports may carry partial content; fill the schema defaults instead of crashing.
  const parsed = TimelineContent.safeParse(element.content);
  const c = parsed.success ? parsed.data : TimelineContent.parse({});
  const canEdit = !readOnly && !element.locked;
  const total = Math.max(1, totalBeats(c));
  const ranges = sectionRanges(c.sections, c.beatsPerBar);

  const linked = useDoc(useShallow((s) => c.clips.map((k) => s.elements[k.elementId])));
  const others = useSelection(useShallow((s) => s.ids.filter((id) => id !== element.id)));

  const [drag, setDrag] = useState<ClipDrag | null>(null);
  const clips = drag ? c.clips.map((k) => (k.id === drag.id ? { ...k, ...drag } : k)) : c.clips;
  const overlaps = overlappingIds(clips);

  const [current, setCurrent] = useState(-1);
  const playheadRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const clipsRef = useRef(clips);
  useEffect(() => {
    clipsRef.current = clips;
  });
  const transport = usePlayback({
    bpm: c.bpm,
    beatsPerBar: c.beatsPerBar,
    totalBeats: total,
    onFrame: (beat) => {
      const ph = playheadRef.current;
      if (ph) {
        ph.style.display = beat < 0 ? "none" : "";
        ph.style.left = pct(Math.max(0, beat), total);
      }
      if (clockRef.current) clockRef.current.textContent = fmtTimecode(beatsToSec(Math.max(0, beat), c.bpm));
      const idx = beat < 0 ? -1 : clipAt(clipsRef.current, beat);
      setCurrent((prev) => (prev === idx ? prev : idx));
    },
  });

  const rootRef = useRef<HTMLDivElement>(null);
  // Native, so it runs before the canvas viewport's dblclick (which would enter edit mode or add a note).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onDbl = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!t.closest("[data-interactive]")) return;
      e.stopPropagation();
      const id = t.closest<HTMLElement>("[data-clip-el]")?.dataset.clipEl;
      const el = id ? getWorkspace().bus.state.elements[id] : undefined;
      if (el) void rt.camera.flyToRect(el, { maxZoom: 1.5, padding: 112 });
    };
    root.addEventListener("dblclick", onDbl);
    return () => root.removeEventListener("dblclick", onDbl);
  }, [rt]);

  const set = (content: Partial<TimelineContent>, label: string, mergeKey?: string) =>
    getWorkspace().bus.dispatch(cmd.updateContent({ id: element.id, content }), { label, mergeKey });

  const runtime = beatsToSec(total, c.bpm);
  const cut = beatsToSec(
    unionRanges(clips.map((k) => ({ start: k.startBeat, end: k.startBeat + k.lenBeats }))).reduce(
      (n, r) => n + r.end - r.start,
      0,
    ),
    c.bpm,
  );
  const songCoverage = coverage(clips, { start: 0, end: total });

  const addSelected = () => {
    const state = getWorkspace().bus.state;
    const cards = others
      .map((id) => state.elements[id])
      .filter((el): el is ElementRecord => !!el && el.boardId === element.boardId && el.type !== "timeline")
      .sort((a, b) => a.x - b.x || a.y - b.y);
    if (!cards.length) return;
    let at = Math.max(0, ...c.clips.map((k) => k.startBeat + k.lenBeats));
    const added: TimelineClip[] = cards.map((el) => {
      const lenBeats = defaultClipBeats(shotDuration(el), c.bpm, c.beatsPerBar);
      const clip = { id: nanoid(8), elementId: el.id, startBeat: at, lenBeats };
      at += lenBeats;
      return clip;
    });
    set({ clips: [...c.clips, ...added] }, added.length === 1 ? "Add clip" : `Add ${added.length} clips`);
  };

  if (lod === "low" && !editing) return <LowDetail c={c} ranges={ranges} total={total} />;

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden rounded-[inherit] text-fg">
      <FilmCardHeader
        id={element.id}
        createdAt={element.createdAt}
        kind="Timeline"
        meta={
          editing ? (
            <input
              data-interactive
              aria-label="Timeline title"
              defaultValue={c.title}
              onFocus={() => getWorkspace().bus.history.seal()}
              onChange={(e) => set({ title: e.target.value }, "Rename timeline", `timeline:${element.id}:title`)}
              onKeyDown={(e) => e.key === "Escape" && selection.edit(null)}
              className={`h-6 w-48 rounded-[4px] ${inputBorder} bg-bg px-1.5 text-[13px] text-fg outline-none focus:border-accent`}
            />
          ) : (
            <span className="truncate text-fg">{c.title || "Untitled track"}</span>
          )
        }
        right={
          <Readout
            runtime={runtime}
            cut={cut}
            coverage={songCoverage.pct}
            hasClips={clips.length > 0}
            now={
              transport.playing && current >= 0 ? clipLabel(linked[c.clips.findIndex((k) => k.id === clips[current]?.id)]) : null
            }
          />
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
        <Header
          c={c}
          canEdit={canEdit}
          editing={editing}
          set={set}
          elementId={element.id}
          transport={transport}
          clockRef={clockRef}
          runtime={runtime}
          addCount={others.length}
          onAdd={addSelected}
        />
        {editing ? (
          <SectionEditor c={c} set={set} elementId={element.id} />
        ) : (
          <div className="relative mt-2 flex min-h-0 flex-1 flex-col">
            <Ruler total={total} beatsPerBar={c.beatsPerBar} width={element.w - 32} />
            <SectionLane ranges={ranges} total={total} clips={clips} linked={linked} c={c} width={element.w - 32} />
            <ClipLane
              c={c}
              clips={clips}
              linked={linked}
              total={total}
              lod={lod}
              gaps={songCoverage.gaps}
              ranges={ranges}
              overlaps={overlaps}
              current={transport.playing ? current : -1}
              canEdit={canEdit}
              readOnly={readOnly}
              width={element.w - 32}
              setDrag={setDrag}
              commit={(clipsNext, label) => set({ clips: clipsNext }, label)}
              onOpen={(id) => {
                const el = getWorkspace().bus.state.elements[id];
                if (!el) return;
                if (readOnly) void rt.camera.flyToRect(el, { maxZoom: 1.5, padding: 112 });
                else selection.select([id]);
              }}
            />
            <div
              ref={playheadRef}
              aria-hidden
              className="pointer-events-none absolute bottom-0 top-0 z-20 w-0"
              style={{ display: "none", left: 0 }}
            >
              <div className="absolute -left-[5px] top-0 h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-accent" />
              <div className="absolute -left-px bottom-0 top-0 w-[2px] bg-accent shadow-[0_0_10px_var(--accent)]" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- header ----------

const ctrl =
  "inline-flex h-7 items-center gap-1.5 rounded-[4px] border border-border bg-bg-elev px-2.5 text-[12px] font-medium text-fg-muted transition-colors duration-150 hover:border-border-strong hover:text-fg disabled:pointer-events-none disabled:opacity-40";

function Header({
  c,
  canEdit,
  editing,
  set,
  elementId,
  transport,
  clockRef,
  runtime,
  addCount,
  onAdd,
}: {
  c: TimelineContent;
  canEdit: boolean;
  editing: boolean;
  set: (content: Partial<TimelineContent>, label: string, mergeKey?: string) => unknown;
  elementId: string;
  transport: ReturnType<typeof usePlayback>;
  clockRef: RefObject<HTMLSpanElement | null>;
  runtime: number;
  addCount: number;
  onAdd: () => void;
}) {
  const taps = useRef<number[]>([]);
  const [tapped, setTapped] = useState(false);
  const tap = () => {
    const now = performance.now();
    if (!taps.current.length || now - taps.current[taps.current.length - 1] > 2000) getWorkspace().bus.history.seal();
    taps.current = pushTap(taps.current, now);
    setTapped(true);
    setTimeout(() => setTapped(false), 90);
    const bpm = tapTempo(taps.current);
    if (bpm && bpm >= 30 && bpm <= 300) set({ bpm }, "Tap tempo", `timeline:${elementId}:tap`);
  };
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap">
      <div className="flex items-center gap-1.5">
        <button
          data-interactive
          type="button"
          aria-label={transport.playing ? "Stop" : "Play"}
          title={transport.playing ? "Stop" : "Play"}
          onClick={transport.toggle}
          className={`grid h-7 w-7 place-items-center rounded-full transition-colors duration-150 ${
            transport.playing ? "bg-fg text-bg" : "bg-accent text-white hover:brightness-110"
          }`}
        >
          {transport.playing ? (
            <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden>
              <rect x="2" y="2" width="8" height="8" rx="1" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 12 12" className="ml-0.5 h-3 w-3" aria-hidden>
              <path d="M3 1.8v8.4L10.2 6z" fill="currentColor" />
            </svg>
          )}
        </button>
        <span className="mr-1 font-display text-[12px] tabular-nums text-fg-muted" title="Timecode at 25 fps" data-timecode>
          <span ref={clockRef} className="text-fg">
            {fmtTimecode(0)}
          </span>
          <span className="text-fg-faint"> / {fmtTimecode(runtime)}</span>
        </span>
        <button
          data-interactive
          type="button"
          aria-pressed={transport.clickOn}
          onClick={transport.toggleClick}
          title="Metronome click"
          className={`${ctrl} ${transport.clickOn ? "!border-accent !text-fg" : ""}`}
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
            <path d="M4 11h4l-1.2-9h-1.6zM6 8l3.5-5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
          Click
        </button>
      </div>

      <span className="mx-1 h-4 w-px bg-border" />

      <label className="flex items-center gap-1.5 text-[12px] text-fg-faint">
        <NumberField
          key={c.bpm}
          label="BPM"
          value={c.bpm}
          min={30}
          max={300}
          step={0.5}
          disabled={!canEdit}
          onCommit={(bpm) => set({ bpm }, "Change tempo")}
          className="w-[4.6em]"
        />
        BPM
      </label>
      <button
        data-interactive
        type="button"
        disabled={!canEdit}
        onPointerDown={(e) => {
          if (e.button === 0) tap(); // on press, not release: taps land on the beat
        }}
        title="Tap tempo: tap 4+ times on the beat"
        className={`${ctrl} ${tapped ? "!border-accent !bg-accent/20 !text-fg" : ""}`}
      >
        Tap
      </button>
      <select
        data-interactive
        aria-label="Beats per bar"
        value={c.beatsPerBar}
        disabled={!canEdit}
        onChange={(e) => set({ beatsPerBar: Number(e.target.value) }, "Change time signature")}
        className={`${ctrl} appearance-none pr-2.5 tabular-nums`}
      >
        {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n}/4
          </option>
        ))}
      </select>

      {canEdit && (
        <>
          <span className="mx-1 h-4 w-px bg-border" />
          <button
            data-interactive
            type="button"
            disabled={addCount === 0}
            onClick={onAdd}
            title={addCount ? "Place the other selected cards on the timeline" : "Shift-select cards with this timeline first"}
            className={`${ctrl} ${addCount ? "!border-accent/60 !text-fg" : ""}`}
          >
            + Add selected{addCount ? ` (${addCount})` : ""}
          </button>
          <button data-interactive type="button" onClick={() => selection.edit(editing ? null : elementId)} className={ctrl}>
            {editing ? "Done" : "Sections"}
          </button>
        </>
      )}
    </div>
  );
}

function Readout({
  runtime,
  cut,
  coverage: cov,
  hasClips,
  now,
}: {
  runtime: number;
  cut: number;
  coverage: number;
  hasClips: boolean;
  now: string | null;
}) {
  const covTone = cov >= 99.5 ? "text-ok" : cov > 0 ? "text-fg" : "text-fg-faint";
  return (
    <span className="shrink-0 truncate whitespace-nowrap pl-2 text-[12px] tabular-nums text-fg-faint" data-timeline-readout>
      {now ? (
        <span className="text-fg-muted">
          Now <b className="font-semibold text-accent">{now}</b>
        </span>
      ) : (
        <>
          Runtime <b className="font-semibold text-fg">{fmtRuntime(runtime)}</b>
          {hasClips && (
            <>
              {" · "}Cut <b className="font-semibold text-fg">{fmtRuntime(cut)}</b>
              {" · "}Coverage <b className={`font-semibold ${covTone}`}>{Math.round(cov)} %</b>
            </>
          )}
        </>
      )}
    </span>
  );
}

/** Number input that commits on Enter/blur (typing "1" on the way to "120" must not clamp to 30). */
function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  disabled,
  onCommit,
  className = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onCommit: (v: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || draft.trim() === "") return setDraft(String(value));
    const v = Math.min(max, Math.max(min, Math.round(n / step) * step));
    setDraft(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <input
      data-interactive
      aria-label={label}
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={`h-7 rounded-[4px] ${inputBorder} bg-bg px-1.5 text-center text-[13px] font-semibold tabular-nums text-fg outline-none focus:border-accent disabled:opacity-70 ${className}`}
    />
  );
}

// ---------- lanes ----------

/** Bar numbers, thinned so labels stay ≥ ~28 world px apart. */
function Ruler({ total, beatsPerBar, width }: { total: number; beatsPerBar: number; width: number }) {
  const bars = Math.ceil(total / beatsPerBar);
  const barW = width / bars;
  const every = [1, 2, 4, 8, 16, 32, 64].find((k) => k * barW >= 28) ?? 128;
  const marks = [];
  for (let b = 0; b < bars; b += every) marks.push(b);
  return (
    <div className="relative h-4 shrink-0 text-[10.5px] tabular-nums text-fg-faint">
      {marks.map((b) => (
        <span
          key={b}
          className="absolute top-0 border-l border-fg/20 pl-1 leading-none"
          style={{ left: pct(b * beatsPerBar, total) }}
        >
          {b + 1}
        </span>
      ))}
    </div>
  );
}

function SectionLane({
  ranges,
  total,
  clips,
  linked,
  c,
  width,
}: {
  ranges: ReturnType<typeof sectionRanges>;
  total: number;
  clips: readonly TimelineClip[];
  linked: readonly (ElementRecord | undefined)[];
  c: TimelineContent;
  width: number;
}) {
  const byElement = new Map(c.clips.map((k, i) => [k.elementId, linked[i]]));
  // Zoomed out on the board: fewer, bigger words so the song shape still reads.
  const far = !useZoomAbove(0.6);
  return (
    <div className="relative h-[54px] shrink-0">
      {ranges.map((r) => {
        const color = sectionColor(r.label);
        const inSec = clipsStartingIn(clips, r);
        const cov = coverage(clips, r);
        const sizes = new Set(inSec.map((k) => shotSize(byElement.get(k.elementId))).filter(Boolean));
        const secs = beatsToSec(
          inSec.reduce((n, k) => n + k.lenBeats, 0),
          c.bpm,
        );
        const blockW = ((r.end - r.start) / total) * width;
        const p = Math.round(cov.pct);
        const empty = inSec.length === 0;
        const detail = [
          `${inSec.length} shot${inSec.length === 1 ? "" : "s"}`,
          `${Math.round(secs)} s`,
          sizes.size ? `${sizes.size} size${sizes.size === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <div
            key={r.id}
            data-section={r.label}
            title={empty ? `${r.label}: no shots yet` : `${r.label}: ${detail} · ${p} %`}
            className="absolute bottom-0 top-0 overflow-hidden rounded-[4px] border-l-2 px-2 pt-1"
            style={{
              left: pct(r.start, total),
              width: `calc(${pct(r.end - r.start, total)} - 2px)`,
              borderColor: color,
              background: `color-mix(in oklch, ${color} 17%, transparent)`,
            }}
          >
            <div className="flex items-baseline gap-1.5">
              <span className={`truncate font-semibold leading-tight ${far ? "text-[22px]" : "text-[13px]"}`} style={{ color }}>
                {r.label}
              </span>
              {blockW > (far ? 120 : 64) && (
                <span
                  data-coverage
                  className={`ml-auto shrink-0 font-semibold tabular-nums ${far ? "text-[22px]" : "text-[12px]"} ${p >= 100 ? "text-ok" : p > 0 ? "text-fg" : "text-fg-faint"}`}
                >
                  {empty ? "—" : `${p}%`}
                </span>
              )}
            </div>
            {!far && blockW > 120 && !empty && <div className="truncate text-[12px] leading-snug text-fg-muted">{detail}</div>}
            {!empty && (
              <div className="absolute inset-x-2 bottom-1.5 h-[3px] overflow-hidden rounded-full bg-fg/10">
                <div className="h-full rounded-full" style={{ width: `${cov.pct}%`, background: color }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ClipLane({
  c,
  clips,
  linked,
  total,
  lod,
  gaps,
  ranges,
  overlaps,
  current,
  canEdit,
  readOnly,
  width,
  setDrag,
  commit,
  onOpen,
}: {
  width: number;
  c: TimelineContent;
  clips: readonly TimelineClip[];
  linked: readonly (ElementRecord | undefined)[];
  total: number;
  lod: ElementRenderProps["lod"];
  gaps: { start: number; end: number }[];
  ranges: ReturnType<typeof sectionRanges>;
  overlaps: ReadonlySet<string>;
  current: number;
  canEdit: boolean;
  readOnly: boolean;
  setDrag: (d: ClipDrag | null) => void;
  commit: (clips: TimelineClip[], label: string) => void;
  onOpen: (elementId: string) => void;
}) {
  const laneRef = useRef<HTMLDivElement>(null);
  const linkedById = new Map(c.clips.map((k, i) => [k.id, linked[i]]));
  const order = new Map([...clips].sort((a, b) => a.startBeat - b.startBeat).map((k, i) => [k.id, i + 1]));
  const far = !useZoomAbove(0.6);
  const barPct = (c.beatsPerBar / total) * 100;
  const beatPct = (1 / total) * 100;

  const startDrag = (e: ReactPointerEvent, clip: TimelineClip, mode: "move" | "resize") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const lane = laneRef.current;
    if (!lane) return;
    const target = e.currentTarget as HTMLElement;
    const beatsPerPx = total / lane.getBoundingClientRect().width; // screen px, so camera zoom is built in
    const x0 = e.clientX;
    let moved = false;
    let next: ClipDrag = { id: clip.id, startBeat: clip.startBeat, lenBeats: clip.lenBeats };
    if (canEdit) target.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      if (!canEdit) return;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      const step = ev.altKey ? 0.25 : 1;
      const delta = (ev.clientX - x0) * beatsPerPx;
      if (mode === "move") {
        const start = Math.min(snapBeat(clip.startBeat + delta, step), Math.max(0, total - clip.lenBeats));
        next = { ...next, startBeat: start };
      } else {
        const end = Math.min(total, Math.max(clip.startBeat + step, snapBeat(clip.startBeat + clip.lenBeats + delta, step)));
        next = { ...next, lenBeats: Math.max(step, end - clip.startBeat) };
      }
      setDrag(next);
    };
    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onCancel);
      setDrag(null);
      if (!moved) return mode === "move" && onOpen(clip.elementId);
      if (next.startBeat === clip.startBeat && next.lenBeats === clip.lenBeats) return;
      commit(
        c.clips.map((k) => (k.id === clip.id ? { ...k, startBeat: next.startBeat, lenBeats: next.lenBeats } : k)),
        mode === "move" ? "Move clip" : "Resize clip",
      );
    };
    const onCancel = () => {
      moved = false;
      next = { ...next, startBeat: clip.startBeat, lenBeats: clip.lenBeats };
      onUp();
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onCancel);
  };

  return (
    <div
      ref={laneRef}
      className="relative mt-1.5 min-h-[52px] flex-1 overflow-hidden rounded-[6px] bg-bg/70 ring-1 ring-inset ring-border/70"
      style={{
        backgroundImage: [
          "linear-gradient(to right, oklch(1 0 0 / 0.09) 1px, transparent 1px)",
          lod === "high" ? "linear-gradient(to right, oklch(1 0 0 / 0.035) 1px, transparent 1px)" : "none",
        ].join(","),
        backgroundSize: `${barPct}% 100%, ${beatPct}% 100%`,
      }}
    >
      {/* Section boundaries run through the clip lane. */}
      {ranges.slice(1).map((r) => (
        <div key={r.id} className="absolute bottom-0 top-0 w-px bg-fg/25" style={{ left: pct(r.start, total) }} />
      ))}
      {clips.length > 0 &&
        gaps.map((g) => (
          <div
            key={g.start}
            data-gap
            className="absolute bottom-0 top-0"
            style={{
              left: pct(g.start, total),
              width: pct(g.end - g.start, total),
              background:
                "repeating-linear-gradient(135deg, color-mix(in oklch, var(--danger) 20%, transparent) 0 2px, transparent 2px 8px)",
            }}
          />
        ))}
      {clips.length === 0 && (
        <p className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <span className="rounded-[4px] bg-bg-elev/90 px-2 py-1 text-[12px] text-fg-faint">
            {readOnly
              ? "No shots placed yet"
              : canEdit
                ? "Shift-select shot cards with this timeline, then + Add selected"
                : "Timeline is locked"}
          </span>
        </p>
      )}
      {clips.map((k, i) => {
        const el = linkedById.get(k.id);
        const missing = !el;
        const label = clipLabel(el);
        // Too narrow for words: shot frames keep "#12", other cards show their order on the track.
        const narrow = (k.lenBeats / total) * width < 56;
        const shown = narrow && !missing ? (el?.type === "shot-frame" ? label.split(" ")[0] : String(order.get(k.id))) : label;
        const isCurrent = i === current;
        const tag = el && el.color !== "none" ? TAG_COLORS[el.color] : null;
        return (
          <div
            key={k.id}
            data-interactive
            data-clip-el={k.elementId}
            data-clip={missing ? "missing" : "ok"}
            role="button"
            tabIndex={-1}
            aria-label={`Clip ${label}`}
            title={`${label} · ${fmtRuntime(beatsToSec(k.startBeat, c.bpm))}–${fmtRuntime(beatsToSec(k.startBeat + k.lenBeats, c.bpm))}${
              missing ? " · the linked card was deleted" : ""
            }`}
            onPointerDown={(e) => startDrag(e, k, "move")}
            className={`group/clip absolute bottom-2 top-2 flex min-w-[6px] touch-none select-none items-center overflow-hidden rounded-[4px] border pl-2 pr-1 text-[12px] font-semibold leading-tight transition-[background-color,box-shadow,color] duration-100 ${
              canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
            } ${
              missing
                ? "border-dashed border-fg-faint bg-transparent font-normal italic text-fg-faint"
                : isCurrent
                  ? "border-accent bg-accent text-white shadow-[0_0_16px_color-mix(in_oklch,var(--accent)_70%,transparent)]"
                  : "border-fg/25 bg-bg-elev-2 text-fg hover:bg-fg/15"
            } ${overlaps.has(k.id) ? "!border-danger ring-2 ring-danger" : ""}`}
            style={{
              left: pct(k.startBeat, total),
              width: `calc(${pct(k.lenBeats, total)} - 2px)`,
              boxShadow: tag && !isCurrent ? `inset 3px 0 0 ${tag}` : undefined,
            }}
          >
            <span className={`truncate ${far ? "text-[15px]" : ""}`}>{shown}</span>
            {canEdit && (
              <>
                <button
                  data-interactive
                  type="button"
                  aria-label={`Remove clip ${label}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    commit(
                      c.clips.filter((x) => x.id !== k.id),
                      "Remove clip",
                    )
                  }
                  className="absolute right-2 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-bg/80 text-[12px] leading-none text-fg opacity-0 transition-opacity hover:bg-danger hover:text-white group-hover/clip:opacity-100 pointer-coarse:opacity-100"
                >
                  ×
                </button>
                <span
                  data-interactive
                  aria-hidden
                  onPointerDown={(e) => startDrag(e, k, "resize")}
                  className="absolute bottom-0 right-0 top-0 w-1.5 cursor-ew-resize touch-none bg-fg/0 transition-colors hover:bg-fg/40 pointer-coarse:w-3"
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Below ~20 % zoom: the song shape and clip blocks only, no text. */
function LowDetail({ c, ranges, total }: { c: TimelineContent; ranges: ReturnType<typeof sectionRanges>; total: number }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="h-4 w-1/4 rounded bg-fg/15" />
      <div className="relative h-[54px]">
        {ranges.map((r) => (
          <div
            key={r.id}
            className="absolute bottom-0 top-0 rounded-[4px]"
            style={{
              left: pct(r.start, total),
              width: `calc(${pct(r.end - r.start, total)} - 4px)`,
              background: sectionColor(r.label),
            }}
          />
        ))}
      </div>
      <div className="relative flex-1 rounded-[6px] bg-bg/70">
        {c.clips.map((k) => (
          <div
            key={k.id}
            className="absolute bottom-2 top-2 rounded-[4px] bg-fg/50"
            style={{ left: pct(k.startBeat, total), width: `calc(${pct(k.lenBeats, total)} - 4px)` }}
          />
        ))}
      </div>
    </div>
  );
}

// ---------- editing ----------

function SectionEditor({
  c,
  set,
  elementId,
}: {
  c: TimelineContent;
  elementId: string;
  set: (content: Partial<TimelineContent>, label: string, mergeKey?: string) => unknown;
}) {
  const update = (sections: TimelineSection[], label: string, mergeKey?: string) => set({ sections }, label, mergeKey);
  const patch = (i: number, p: Partial<TimelineSection>, label: string, mergeKey?: string) =>
    update(
      c.sections.map((s, j) => (j === i ? { ...s, ...p } : s)),
      label,
      mergeKey,
    );
  const move = (i: number, d: -1 | 1) => {
    const next = [...c.sections];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    update(next, "Reorder section");
  };
  const small =
    "grid h-6 w-6 place-items-center rounded-[4px] text-[13px] text-fg-muted transition-colors hover:bg-fg/10 hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="mt-2 grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 overflow-y-auto pb-1">
      {c.sections.map((s, i) => (
        <div key={s.id} className="rounded-[6px] border-l-2 bg-bg/60 p-1.5" style={{ borderColor: sectionColor(s.label) }}>
          <input
            data-interactive
            aria-label={`Section ${i + 1} name`}
            defaultValue={s.label}
            onFocus={() => getWorkspace().bus.history.seal()}
            onChange={(e) => patch(i, { label: e.target.value }, "Rename section", `timeline:${elementId}:section:${s.id}:label`)}
            onKeyDown={(e) => e.key === "Escape" && selection.edit(null)}
            className="h-6 w-full rounded-[4px] bg-transparent px-1 text-[13px] font-semibold outline-none focus:bg-bg"
            style={{ color: sectionColor(s.label) }}
          />
          <div className="mt-1 flex items-center gap-0.5">
            <button
              data-interactive
              type="button"
              aria-label="Move section left"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              className={small}
            >
              ‹
            </button>
            <button
              data-interactive
              type="button"
              aria-label={`Fewer bars in ${s.label}`}
              disabled={s.bars <= 1}
              onClick={() => patch(i, { bars: s.bars - 1 }, "Change section length")}
              className={small}
            >
              −
            </button>
            <NumberField
              key={s.bars}
              label={`Bars in ${s.label}`}
              value={s.bars}
              min={1}
              max={512}
              onCommit={(bars) => patch(i, { bars }, "Change section length")}
              className="!h-6 w-9 !text-[12px]"
            />
            <button
              data-interactive
              type="button"
              aria-label={`More bars in ${s.label}`}
              disabled={s.bars >= 512}
              onClick={() => patch(i, { bars: s.bars + 1 }, "Change section length")}
              className={small}
            >
              +
            </button>
            <button
              data-interactive
              type="button"
              aria-label="Move section right"
              disabled={i === c.sections.length - 1}
              onClick={() => move(i, 1)}
              className={small}
            >
              ›
            </button>
            <button
              data-interactive
              type="button"
              aria-label={`Delete section ${s.label}`}
              onClick={() =>
                update(
                  c.sections.filter((_, j) => j !== i),
                  "Delete section",
                )
              }
              className={`${small} ml-auto hover:!text-danger`}
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <button
        data-interactive
        type="button"
        onClick={() => update([...c.sections, { id: nanoid(8), label: "Section", bars: 8 }], "Add section")}
        className="grid min-h-[62px] place-items-center rounded-[6px] border border-dashed border-border text-[12px] text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        + Section
      </button>
    </div>
  );
}
