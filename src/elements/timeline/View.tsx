"use client";

import { nanoid } from "nanoid";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useShallow } from "zustand/react/shallow";
import { elementCommands } from "@/core/commands";
import type { ElementRecord } from "@/core/board/records";
import { useCanvas, useZoomAbove } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import { imageUrlFromTransfer } from "@/integrations/remote-image/extract";
import { getWorkspace, useDoc } from "@/state/workspace";
import type { ElementRenderProps } from "../registry";
import { elementRegistry } from "../registry";
import { TAG_COLORS } from "../shared/colors";
import { inputBorder } from "../shared/CardForm";
import { FilmCardHeader } from "../shared/FilmCardHeader";
import { fmtTimecode } from "../shared/timecode";
import { useAssetUrl } from "../shared/useAssetUrl";
import { TimelineContent, totalSec, type TimelineClip, type TimelineNote, type TimelineSection } from "./model";
import { usePlayback } from "./playback";
import {
  DEFAULT_CLIP_SEC,
  FPS,
  clipsStartingIn,
  coverage,
  defaultClipSec,
  fmtRuntime,
  fmtSec,
  overlappingIds,
  rulerStep,
  sectionRanges,
  snapSec,
  spanAt,
  unionRanges,
  type SpanLike,
} from "./timing";

const cmd = elementCommands(() => undefined);
const NOTE_SEC = 4;
const NOTE_COLOR = TAG_COLORS.purple;

// ---------- presentation helpers ----------

const SECTION_HUES: [RegExp, string][] = [
  [/^hook|^cold|^teaser|^open/, TAG_COLORS.orange],
  [/^intro|^setup|^establish/, TAG_COLORS.blue],
  [/^build|^develop|^middle|^journey|^conflict/, TAG_COLORS.purple],
  [/^payoff|^climax|^reveal|^peak|^drop/, TAG_COLORS.pink],
  [/^end|^outro|^cta|^logo|^pack/, TAG_COLORS.teal],
  [/^b-?roll|^montage|^product|^detail/, TAG_COLORS.green],
  [/^interview|^talk|^vo|^testimonial/, TAG_COLORS.yellow],
];
const FALLBACK_HUES = [TAG_COLORS.blue, TAG_COLORS.purple, TAG_COLORS.pink, TAG_COLORS.green, TAG_COLORS.yellow];

/** Same label kind → same colour, so every "Payoff" reads as a payoff at a glance. */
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
/** Picture of an image card or a shot frame's frame grab (duck-typed), if any. */
const pictureOf = (el: ElementRecord | undefined): string | null => {
  if (el?.type !== "image" && el?.type !== "shot-frame") return null;
  const k = el.content as { thumbId?: unknown; assetId?: unknown };
  const id = k.thumbId ?? k.assetId;
  return typeof id === "string" && id !== "missing" ? id : null;
};

const pct = (t: number, total: number) => `${(t / total) * 100}%`;

/** Latest saved content (async drops must not append to a stale render's copy). */
function liveContent(id: string): TimelineContent {
  const r = TimelineContent.safeParse(getWorkspace().bus.state.elements[id]?.content);
  return r.success ? r.data : TimelineContent.parse({});
}

// ---------- span dragging (clips and notes) ----------

interface SpanDrag {
  kind: "clip" | "note";
  id: string;
  start: number;
  len: number;
}

/** Move or trim a span on a lane; snaps to 0.5 s, Alt snaps to a frame. A press without movement is a click. */
function startSpanDrag(
  e: ReactPointerEvent,
  kind: SpanDrag["kind"],
  span: SpanLike,
  mode: "move" | "resize",
  o: {
    lane: HTMLElement | null;
    total: number;
    canEdit: boolean;
    setDrag: (d: SpanDrag | null) => void;
    commit: (next: SpanLike, label: string) => void;
    onClick?: () => void;
  },
) {
  if (e.button !== 0 || !o.lane) return;
  e.stopPropagation();
  const target = e.currentTarget as HTMLElement;
  const secPerPx = o.total / o.lane.getBoundingClientRect().width; // screen px, so camera zoom is built in
  const x0 = e.clientX;
  let moved = false;
  let next = { kind, id: span.id, start: span.start, len: span.len };
  if (o.canEdit) target.setPointerCapture(e.pointerId);
  const onMove = (ev: PointerEvent) => {
    if (!o.canEdit) return;
    if (!moved && Math.abs(ev.clientX - x0) < 3) return;
    moved = true;
    const step = ev.altKey ? 1 / FPS : 0.5;
    const delta = (ev.clientX - x0) * secPerPx;
    if (mode === "move") {
      next = { ...next, start: Math.min(snapSec(span.start + delta, step), Math.max(0, o.total - span.len)) };
    } else {
      const end = Math.min(o.total, Math.max(span.start + step, snapSec(span.start + span.len + delta, step)));
      next = { ...next, len: Math.max(step, end - span.start) };
    }
    o.setDrag(next);
  };
  const onUp = () => {
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", onUp);
    target.removeEventListener("pointercancel", onCancel);
    o.setDrag(null);
    if (!moved) return mode === "move" && o.onClick?.();
    if (next.start === span.start && next.len === span.len) return;
    const what = kind === "clip" ? "clip" : "note";
    o.commit(next, mode === "move" ? `Move ${what}` : `Trim ${what}`);
  };
  const onCancel = () => {
    moved = false;
    onUp();
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", onUp);
  target.addEventListener("pointercancel", onCancel);
}

// ---------- view ----------

/** The edit at a glance: story beats, board cards (images first) as clips, and a free idea track for music and sound. */
export function TimelineView({ element, lod, editing }: ElementRenderProps) {
  const rt = useCanvas();
  const { readOnly } = rt;
  // Snapshots and imports may carry partial content; fill the schema defaults instead of crashing.
  const parsed = TimelineContent.safeParse(element.content);
  const c = parsed.success ? parsed.data : TimelineContent.parse({});
  const canEdit = !readOnly && !element.locked;
  const total = Math.max(1, totalSec(c));
  const ranges = sectionRanges(c.sections);

  const linked = useDoc(useShallow((s) => c.clips.map((k) => s.elements[k.elementId])));
  const others = useSelection(useShallow((s) => s.ids.filter((id) => id !== element.id)));

  const [drag, setDrag] = useState<SpanDrag | null>(null);
  const withDrag = <T extends SpanLike>(list: T[], kind: SpanDrag["kind"]) =>
    drag?.kind === kind ? list.map((k) => (k.id === drag.id ? { ...k, start: drag.start, len: drag.len } : k)) : list;
  const clips = withDrag(c.clips, "clip");
  const notes = withDrag(c.notes, "note");
  const overlaps = overlappingIds(clips);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  const [current, setCurrent] = useState({ clip: -1, note: -1 });
  const playheadRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const live = useRef({ clips, notes, c, canEdit, total });
  useEffect(() => {
    live.current = { clips, notes, c, canEdit, total };
  });
  const transport = usePlayback({
    totalSec: total,
    onFrame: (t) => {
      const ph = playheadRef.current;
      if (ph) {
        ph.style.display = t < 0 ? "none" : "";
        ph.style.left = pct(Math.max(0, t), total);
      }
      if (clockRef.current) clockRef.current.textContent = fmtTimecode(Math.max(0, t));
      const next = t < 0 ? { clip: -1, note: -1 } : { clip: spanAt(live.current.clips, t), note: spanAt(live.current.notes, t) };
      setCurrent((prev) => (prev.clip === next.clip && prev.note === next.note ? prev : next));
    },
  });

  const set = (content: Partial<TimelineContent>, label: string, mergeKey?: string) =>
    getWorkspace().bus.dispatch(cmd.updateContent({ id: element.id, content }), { label, mergeKey });

  const addNote = (at?: number) => {
    const { c: cur, total: tot } = live.current;
    const start = Math.min(snapSec(at ?? Math.max(0, ...cur.notes.map((n) => n.start + n.len))), Math.max(0, tot - NOTE_SEC));
    const note: TimelineNote = { id: nanoid(8), text: "", start, len: Math.min(NOTE_SEC, tot) };
    set({ notes: [...cur.notes, note] }, "Add note");
    setEditNote(note.id);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const timeAt = (clientX: number): number | null => {
    const lane = rootRef.current?.querySelector<HTMLElement>("[data-clip-lane]");
    if (!lane) return null;
    const r = lane.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * live.current.total;
  };

  // Native, so it runs before the canvas viewport's dblclick (which would enter edit mode or add a note card).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onDbl = (e: MouseEvent) => {
      const t = e.target as Element;
      const noteId = t.closest<HTMLElement>("[data-note-id]")?.dataset.noteId;
      if (noteId || t.closest("[data-note-lane]")) {
        e.stopPropagation();
        if (!live.current.canEdit) return;
        if (noteId) return setEditNote(noteId);
        const at = timeAt(e.clientX);
        if (at != null) addNote(at - NOTE_SEC / 2);
        return;
      }
      if (!t.closest("[data-interactive]")) return;
      e.stopPropagation();
      const id = t.closest<HTMLElement>("[data-clip-el]")?.dataset.clipEl;
      const el = id ? getWorkspace().bus.state.elements[id] : undefined;
      if (el) void rt.camera.flyToRect(el, { maxZoom: 1.5, padding: 112 });
    };
    root.addEventListener("dblclick", onDbl);
    return () => root.removeEventListener("dblclick", onDbl);
    // addNote/timeAt only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rt]);

  // Images dropped on the timeline (files, or dragged from another site) become image cards under it and clips at the drop time.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !canEdit) return;
    const wants = (e: DragEvent) => {
      const types = [...(e.dataTransfer?.types ?? [])];
      return types.includes("Files") || types.includes("text/uri-list") || types.includes("text/html");
    };
    const over = (e: DragEvent) => {
      if (!wants(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropping(true);
    };
    const leave = (e: DragEvent) => {
      if (!root.contains(e.relatedTarget as Node | null)) setDropping(false);
    };
    const drop = async (e: DragEvent) => {
      setDropping(false);
      const dt = e.dataTransfer;
      if (!dt || !wants(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const files = [...dt.files].filter((f) => f.type.startsWith("image/"));
      const url = files.length ? null : imageUrlFromTransfer(dt);
      if (!files.length && !url) return;
      const at = snapSec(timeAt(e.clientX) ?? 0);
      const el = getWorkspace().bus.state.elements[element.id];
      if (!el) return;
      const below = { x: el.x, y: el.y + el.h + 180 };
      const { importImages, importImageUrl } = await import("@/canvas/actions"); // dynamic: actions imports the element registry
      const ids = files.length ? await importImages(rt, files, below) : await importImageUrl(rt, url!, below);
      if (!ids.length) return;
      const cur = liveContent(element.id);
      const tot = Math.max(1, totalSec(cur));
      let start = Math.min(at, Math.max(0, tot - DEFAULT_CLIP_SEC));
      const added = ids.map((elementId) => {
        const clip = { id: nanoid(8), elementId, start, len: DEFAULT_CLIP_SEC };
        start += DEFAULT_CLIP_SEC;
        return clip;
      });
      set({ clips: [...cur.clips, ...added] }, added.length === 1 ? "Add clip" : `Add ${added.length} clips`);
    };
    root.addEventListener("dragover", over);
    root.addEventListener("dragleave", leave);
    root.addEventListener("drop", drop);
    return () => {
      root.removeEventListener("dragover", over);
      root.removeEventListener("dragleave", leave);
      root.removeEventListener("drop", drop);
    };
    // set/timeAt read the store and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element.id, canEdit, rt]);

  const cut = unionRanges(clips.map((k) => ({ start: k.start, end: k.start + k.len }))).reduce((n, r) => n + r.end - r.start, 0);
  const cutCoverage = coverage(clips, { start: 0, end: total });

  const addSelected = () => {
    const state = getWorkspace().bus.state;
    const cards = others
      .map((id) => state.elements[id])
      .filter((el): el is ElementRecord => !!el && el.boardId === element.boardId && el.type !== "timeline")
      .sort((a, b) => a.x - b.x || a.y - b.y);
    if (!cards.length) return;
    let at = Math.max(0, ...c.clips.map((k) => k.start + k.len));
    const added: TimelineClip[] = cards.map((el) => {
      const len = defaultClipSec(shotDuration(el));
      const clip = { id: nanoid(8), elementId: el.id, start: at, len };
      at += len;
      return clip;
    });
    set({ clips: [...c.clips, ...added] }, added.length === 1 ? "Add clip" : `Add ${added.length} clips`);
  };

  if (lod === "low" && !editing) return <LowDetail c={c} ranges={ranges} total={total} />;

  const laneWidth = element.w - 32;
  const nowClip = transport.playing && current.clip >= 0 ? clips[current.clip] : undefined;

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
            <span className="truncate text-fg">{c.title || "Untitled edit"}</span>
          )
        }
        right={
          <Readout
            runtime={total}
            cut={cut}
            coverage={cutCoverage.pct}
            hasClips={clips.length > 0}
            now={nowClip ? clipLabel(linked[c.clips.findIndex((k) => k.id === nowClip.id)]) : null}
          />
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
        <Header
          canEdit={canEdit}
          editing={editing}
          elementId={element.id}
          transport={transport}
          clockRef={clockRef}
          runtime={total}
          addCount={others.length}
          onAdd={addSelected}
          onAddNote={() => addNote()}
        />
        {editing ? (
          <SectionEditor c={c} set={set} elementId={element.id} />
        ) : (
          <div className="relative mt-2 flex min-h-0 flex-1 flex-col">
            <Ruler total={total} width={laneWidth} />
            <SectionLane ranges={ranges} total={total} clips={clips} linked={linked} c={c} width={laneWidth} />
            <ClipLane
              c={c}
              clips={clips}
              linked={linked}
              total={total}
              lod={lod}
              gaps={cutCoverage.gaps}
              ranges={ranges}
              overlaps={overlaps}
              current={transport.playing ? current.clip : -1}
              canEdit={canEdit}
              readOnly={readOnly}
              dropping={dropping}
              width={laneWidth}
              setDrag={setDrag}
              commit={(next, label) => set({ clips: c.clips.map((k) => (k.id === next.id ? { ...k, ...next } : k)) }, label)}
              remove={(id) => set({ clips: c.clips.filter((x) => x.id !== id) }, "Remove clip")}
              onOpen={(id) => {
                const el = getWorkspace().bus.state.elements[id];
                if (!el) return;
                if (readOnly) void rt.camera.flyToRect(el, { maxZoom: 1.5, padding: 112 });
                else selection.select([id]);
              }}
            />
            <NoteLane
              notes={notes}
              total={total}
              canEdit={canEdit}
              readOnly={readOnly}
              current={transport.playing ? current.note : -1}
              editNote={editNote}
              setEditNote={setEditNote}
              setDrag={setDrag}
              patch={(id, p, label, mergeKey) =>
                set({ notes: liveContent(element.id).notes.map((n) => (n.id === id ? { ...n, ...p } : n)) }, label, mergeKey)
              }
              remove={(id) => set({ notes: liveContent(element.id).notes.filter((n) => n.id !== id) }, "Remove note")}
              elementId={element.id}
              width={laneWidth}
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
  canEdit,
  editing,
  elementId,
  transport,
  clockRef,
  runtime,
  addCount,
  onAdd,
  onAddNote,
}: {
  canEdit: boolean;
  editing: boolean;
  elementId: string;
  transport: ReturnType<typeof usePlayback>;
  clockRef: RefObject<HTMLSpanElement | null>;
  runtime: number;
  addCount: number;
  onAdd: () => void;
  onAddNote: () => void;
}) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap">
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

      {canEdit && (
        <>
          <span className="mx-1 h-4 w-px bg-border" />
          <button
            data-interactive
            type="button"
            disabled={addCount === 0}
            onClick={onAdd}
            title={addCount ? "Place the other selected cards on the timeline" : "Shift-select cards with this timeline first, or drop images on it"}
            className={`${ctrl} ${addCount ? "!border-accent/60 !text-fg" : ""}`}
          >
            + Add selected{addCount ? ` (${addCount})` : ""}
          </button>
          <button data-interactive type="button" onClick={onAddNote} title="Music, sound or any idea on the idea track" className={ctrl}>
            + Note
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

/** Number input that commits on Enter/blur (typing "1" on the way to "12" must not clamp early). */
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
    const n = Number(draft.replace(",", "."));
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

/** Time marks in m:ss, thinned so labels stay ≥ ~36 world px apart. */
function Ruler({ total, width }: { total: number; width: number }) {
  const step = rulerStep(width / total);
  const marks = [];
  for (let t = 0; t < total; t += step) marks.push(t);
  return (
    <div className="relative h-4 shrink-0 text-[10.5px] tabular-nums text-fg-faint">
      {marks.map((t) => (
        <span key={t} className="absolute top-0 border-l border-fg/20 pl-1 leading-none" style={{ left: pct(t, total) }}>
          {fmtRuntime(t)}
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
  // Zoomed out on the board: fewer, bigger words so the story shape still reads.
  const far = !useZoomAbove(0.6);
  return (
    <div className="relative h-[46px] shrink-0">
      {ranges.map((r) => {
        const color = sectionColor(r.label);
        const inSec = clipsStartingIn(clips, r);
        const cov = coverage(clips, r);
        const sizes = new Set(inSec.map((k) => shotSize(byElement.get(k.elementId))).filter(Boolean));
        const blockW = ((r.end - r.start) / total) * width;
        const p = Math.round(cov.pct);
        const empty = inSec.length === 0;
        const detail = [
          `${inSec.length} clip${inSec.length === 1 ? "" : "s"}`,
          fmtSec(r.sec),
          sizes.size ? `${sizes.size} size${sizes.size === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <div
            key={r.id}
            data-section={r.label}
            title={empty ? `${r.label} (${fmtSec(r.sec)}): no clips yet` : `${r.label}: ${detail} · ${p} %`}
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
              {blockW > (far ? 160 : 110) && (
                <span
                  data-coverage
                  className={`ml-auto shrink-0 font-semibold tabular-nums ${far ? "text-[22px]" : "text-[12px]"} ${p >= 100 ? "text-ok" : p > 0 ? "text-fg" : "text-fg-faint"}`}
                >
                  {empty ? fmtSec(r.sec) : `${p}%`}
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

/** Image cards repeat their picture along the clip, like a filmstrip in an editor. */
function ClipPicture({ assetId }: { assetId: string }) {
  const url = useAssetUrl(assetId);
  if (!url) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ backgroundImage: `url(${url})`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x", backgroundPosition: "center" }}
    />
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
  dropping,
  width,
  setDrag,
  commit,
  remove,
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
  dropping: boolean;
  setDrag: (d: SpanDrag | null) => void;
  commit: (next: SpanLike, label: string) => void;
  remove: (id: string) => void;
  onOpen: (elementId: string) => void;
}) {
  const laneRef = useRef<HTMLDivElement>(null);
  const linkedById = new Map(c.clips.map((k, i) => [k.id, linked[i]]));
  const order = new Map([...clips].sort((a, b) => a.start - b.start).map((k, i) => [k.id, i + 1]));
  const far = !useZoomAbove(0.6);
  const major = rulerStep(width / total);
  const showMinor = lod === "high" && major > 1 && width / total >= 6;

  return (
    <div
      ref={laneRef}
      data-clip-lane
      className={`relative mt-1.5 min-h-[64px] flex-1 overflow-hidden rounded-[6px] bg-bg/70 ring-1 ring-inset transition-shadow ${
        dropping ? "ring-2 ring-accent" : "ring-border/70"
      }`}
      style={{
        backgroundImage: [
          "linear-gradient(to right, oklch(1 0 0 / 0.09) 1px, transparent 1px)",
          showMinor ? "linear-gradient(to right, oklch(1 0 0 / 0.035) 1px, transparent 1px)" : "none",
        ].join(","),
        backgroundSize: `${(major / total) * 100}% 100%, ${(1 / total) * 100}% 100%`,
      }}
    >
      {/* Section boundaries run through the picture track. */}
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
      {(clips.length === 0 || dropping) && (
        <p className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <span className="rounded-[4px] bg-bg-elev/90 px-2 py-1 text-[12px] text-fg-faint">
            {dropping
              ? "Drop to add as clips here"
              : readOnly
                ? "No clips placed yet"
                : canEdit
                  ? "Drop images here, or shift-select cards and + Add selected"
                  : "Timeline is locked"}
          </span>
        </p>
      )}
      {clips.map((k, i) => {
        const el = linkedById.get(k.id);
        const missing = !el;
        const label = clipLabel(el);
        const picture = pictureOf(el);
        // Too narrow for words: shot frames keep "#12", other cards show their order on the track.
        const narrow = (k.len / total) * width < 56;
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
            title={`${label} · ${fmtSec(k.len)} · ${fmtRuntime(k.start)}–${fmtRuntime(k.start + k.len)}${
              missing ? " · the linked card was deleted" : ""
            }`}
            onPointerDown={(e) =>
              startSpanDrag(e, "clip", k, "move", {
                lane: laneRef.current,
                total,
                canEdit,
                setDrag,
                commit,
                onClick: () => onOpen(k.elementId),
              })
            }
            className={`group/clip absolute bottom-1.5 top-1.5 flex min-w-[6px] touch-none select-none overflow-hidden rounded-[4px] border text-[12px] font-semibold leading-tight transition-[background-color,box-shadow,color] duration-100 ${
              picture ? "items-end" : "items-center"
            } ${canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${
              missing
                ? "border-dashed border-fg-faint bg-transparent font-normal italic text-fg-faint"
                : isCurrent
                  ? "border-accent bg-accent text-white shadow-[0_0_16px_color-mix(in_oklch,var(--accent)_70%,transparent)]"
                  : "border-fg/25 bg-bg-elev-2 text-fg hover:bg-fg/15"
            } ${overlaps.has(k.id) ? "!border-danger ring-2 ring-danger" : ""}`}
            style={{
              left: pct(k.start, total),
              width: `calc(${pct(k.len, total)} - 2px)`,
              boxShadow: tag && !isCurrent ? `inset 3px 0 0 ${tag}` : undefined,
            }}
          >
            {picture && <ClipPicture assetId={picture} />}
            <span
              className={`relative truncate px-2 ${far ? "text-[15px]" : ""} ${
                picture ? "w-full bg-gradient-to-t from-black/80 to-transparent pb-1 pt-3 text-white" : ""
              }`}
            >
              {shown}
            </span>
            {isCurrent && picture && <span aria-hidden className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-accent" />}
            {canEdit && (
              <>
                <button
                  data-interactive
                  type="button"
                  aria-label={`Remove clip ${label}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => remove(k.id)}
                  className="absolute right-2 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-bg/80 text-[12px] leading-none text-fg opacity-0 transition-opacity hover:bg-danger hover:text-white group-hover/clip:opacity-100 pointer-coarse:opacity-100"
                >
                  ×
                </button>
                <span
                  data-interactive
                  aria-hidden
                  onPointerDown={(e) =>
                    startSpanDrag(e, "clip", k, "resize", { lane: laneRef.current, total, canEdit, setDrag, commit })
                  }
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

/** Idea track: free text placed in time (music, sound, VO, anything). Double-click the lane to add, a note to edit. */
function NoteLane({
  notes,
  total,
  canEdit,
  readOnly,
  current,
  editNote,
  setEditNote,
  setDrag,
  patch,
  remove,
  elementId,
  width,
}: {
  width: number;
  notes: readonly TimelineNote[];
  total: number;
  canEdit: boolean;
  readOnly: boolean;
  current: number;
  editNote: string | null;
  setEditNote: (id: string | null) => void;
  setDrag: (d: SpanDrag | null) => void;
  patch: (id: string, p: Partial<TimelineNote>, label: string, mergeKey?: string) => void;
  remove: (id: string) => void;
  elementId: string;
}) {
  const laneRef = useRef<HTMLDivElement>(null);
  if (readOnly && notes.length === 0) return null;
  const finish = (n: TimelineNote, text: string) => {
    setEditNote(null);
    if (!text.trim()) remove(n.id);
  };
  return (
    <div
      ref={laneRef}
      data-interactive={canEdit ? true : undefined}
      data-note-lane
      title={canEdit ? "Idea track: double-click to add music, sound or any idea" : undefined}
      className="relative mt-1.5 h-8 shrink-0 rounded-[6px] border border-dashed border-border/80"
    >
      {notes.length === 0 && (
        <span className="pointer-events-none absolute inset-0 flex items-center gap-1.5 px-2.5 text-[12px] text-fg-faint">
          <span aria-hidden>♪</span> Idea track: double-click to add music, sound, VO or any idea
        </span>
      )}
      {notes.map((n, i) => {
        const isCurrent = i === current;
        // Ideas matter more than their span: the text may run past a short note, up to the next one (or the lane end).
        const nextStart = Math.min(total, ...notes.filter((x) => x.start > n.start).map((x) => x.start));
        const textMax = Math.max(40, ((nextStart - n.start) / total) * width - 8);
        const commit = (next: SpanLike, label: string) => patch(n.id, { start: next.start, len: next.len }, label);
        return (
          <div
            key={n.id}
            data-interactive
            data-note-id={n.id}
            role="note"
            aria-label={`Note ${n.text || "(empty)"}`}
            title={`${n.text || "Empty note"} · ${fmtRuntime(n.start)}–${fmtRuntime(n.start + n.len)}${canEdit ? " · double-click to edit" : ""}`}
            onPointerDown={(e) => {
              if (editNote === n.id) return e.stopPropagation();
              startSpanDrag(e, "note", n, "move", { lane: laneRef.current, total, canEdit, setDrag, commit });
            }}
            className={`group/note absolute bottom-1 top-1 flex min-w-[6px] touch-none select-none items-center rounded-[4px] border-l-2 pl-1.5 pr-1 text-[12px] leading-none transition-shadow ${
              canEdit ? "cursor-grab active:cursor-grabbing" : ""
            } ${isCurrent ? "shadow-[0_0_14px_color-mix(in_oklch,var(--accent)_60%,transparent)]" : ""}`}
            style={{
              left: pct(n.start, total),
              width: `calc(${pct(n.len, total)} - 2px)`,
              borderColor: NOTE_COLOR,
              background: `color-mix(in oklch, ${NOTE_COLOR} ${isCurrent ? 45 : 22}%, var(--bg-elev))`,
            }}
          >
            {editNote === n.id ? (
              <input
                data-interactive
                autoFocus
                aria-label="Note text"
                defaultValue={n.text}
                placeholder="Music, sound, idea…"
                onFocus={() => getWorkspace().bus.history.seal()}
                onChange={(e) => patch(n.id, { text: e.target.value }, "Edit note", `timeline:${elementId}:note:${n.id}`)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => finish(n, e.target.value)}
                className="relative z-10 h-full shrink-0 rounded-[3px] bg-bg-elev px-1 text-[12px] text-fg outline-none ring-1 ring-accent placeholder:text-fg-faint"
                style={{ width: textMax }}
              />
            ) : (
              <span className="relative z-10 shrink-0 truncate text-fg" style={{ maxWidth: textMax }}>
                {n.text || <i className="text-fg-faint">empty</i>}
              </span>
            )}
            {canEdit && editNote !== n.id && (
              <>
                <button
                  data-interactive
                  type="button"
                  aria-label={`Remove note ${n.text}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => remove(n.id)}
                  className="relative z-20 ml-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-bg/80 text-[12px] leading-none text-fg opacity-0 transition-opacity hover:bg-danger hover:text-white group-hover/note:opacity-100 pointer-coarse:opacity-100"
                >
                  ×
                </button>
                <span
                  data-interactive
                  aria-hidden
                  onPointerDown={(e) => startSpanDrag(e, "note", n, "resize", { lane: laneRef.current, total, canEdit, setDrag, commit })}
                  className="absolute bottom-0 right-0 top-0 w-1.5 cursor-ew-resize touch-none transition-colors hover:bg-fg/40 pointer-coarse:w-3"
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Below ~20 % zoom: the story shape, clip blocks and idea notes only, no text. */
function LowDetail({ c, ranges, total }: { c: TimelineContent; ranges: ReturnType<typeof sectionRanges>; total: number }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="h-4 w-1/4 rounded bg-fg/15" />
      <div className="relative h-[46px]">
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
            style={{ left: pct(k.start, total), width: `calc(${pct(k.len, total)} - 4px)` }}
          />
        ))}
      </div>
      <div className="relative h-6">
        {c.notes.map((n) => (
          <div
            key={n.id}
            className="absolute bottom-0 top-0 rounded-[4px]"
            style={{ left: pct(n.start, total), width: `calc(${pct(n.len, total)} - 4px)`, background: NOTE_COLOR }}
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
    <div className="mt-2 grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2 overflow-y-auto pb-1">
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
              aria-label={`Shorter ${s.label}`}
              disabled={s.sec <= 1}
              onClick={() => patch(i, { sec: s.sec - 1 }, "Change section length")}
              className={small}
            >
              −
            </button>
            <NumberField
              key={s.sec}
              label={`Seconds in ${s.label}`}
              value={s.sec}
              min={0.5}
              max={36000}
              step={0.5}
              onCommit={(sec) => patch(i, { sec }, "Change section length")}
              className="!h-6 w-11 !text-[12px]"
            />
            <span className="text-[11px] text-fg-faint">s</span>
            <button
              data-interactive
              type="button"
              aria-label={`Longer ${s.label}`}
              onClick={() => patch(i, { sec: Math.min(36000, s.sec + 1) }, "Change section length")}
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
        onClick={() => update([...c.sections, { id: nanoid(8), label: "Scene", sec: 10 }], "Add section")}
        className="grid min-h-[62px] place-items-center rounded-[6px] border border-dashed border-border text-[12px] text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        + Section
      </button>
    </div>
  );
}
