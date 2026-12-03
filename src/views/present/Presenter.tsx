"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraState } from "@/canvas/camera";
import { useCanvas, type CanvasRuntime } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import type { ElementRecord } from "@/core/board/records";
import { elementRegistry } from "@/elements/registry";
import { getWorkspace } from "@/state/workspace";
import { Icon } from "../chrome/icons";
import { buildSlides, type Slide } from "./sectionOrder";
import { tick, timecode } from "./timecode";

export const PRESENT_EVENT = "shyft:present";

export const elementText = (el: ElementRecord) => elementRegistry.find(el.type)?.handler.plainText(el).split("\n")[0] ?? "";

export function boardElements(rt: CanvasRuntime): ElementRecord[] {
  return Object.values(getWorkspace().bus.state.elements).filter((e) => e.boardId === rt.boardId);
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Screen px kept clear while framing a slide: the presenter bar below, the viewfinder labels above. */
const BAR_ROOM = 96;
const TOP_ROOM = 48;

/**
 * Fly the camera so `rect` fills the view above the bottom bar (presenter and the palette's "Go to").
 * Padding scales with the screen; zoom is capped so a small section is not blown up.
 */
export function flyToSlide(rt: CanvasRuntime, slide: Pick<Slide, "rect">, durationMs = 900) {
  const { w, h } = rt.camera.viewportSize;
  const pad = Math.min(96, Math.max(20, Math.min(w, h) * 0.06));
  const { rect } = slide;
  const ah = h - BAR_ROOM - TOP_ROOM;
  const zoom = Math.max(0.05, Math.min(2, (w - pad * 2) / Math.max(rect.w, 1), (ah - pad * 2) / Math.max(rect.h, 1)));
  const target = { zoom, x: w / 2 - (rect.x + rect.w / 2) * zoom, y: TOP_ROOM + ah / 2 - (rect.y + rect.h / 2) * zoom };
  return rt.camera.flyTo(target, reducedMotion() ? 0 : durationMs);
}

const NEXT = new Set(["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"]);
const PREV = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]);

/**
 * Presenter mode: sections become slides in reading order and the camera flies between them.
 * While presenting, `html[data-presenting]` hides the chrome and a capture layer swallows pointer and keys,
 * so the board cannot be edited. Starts from `shyft:present` or `autoStart` (share links with `?present=1`).
 */
export function Presenter({
  autoStart = false,
  button = false,
  viewfinder: viewfinderDefault = false,
}: {
  autoStart?: boolean;
  button?: boolean;
  /** Director's viewfinder on when presenting starts (share links: clients see the "camera look"). */
  viewfinder?: boolean;
}) {
  const rt = useCanvas();
  const [slides, setSlides] = useState<Slide[] | null>(null);
  const [index, setIndex] = useState(0);
  const [viewfinder, setViewfinder] = useState(viewfinderDefault);
  const [letterbox, setLetterbox] = useState(false);
  // On phones the selection toolbar spans the top edge, where the Present button sits.
  const hasSelection = useSelection((s) => s.ids.length > 0);
  const saved = useRef<CameraState | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const spot = useRef<HTMLDivElement>(null);

  // Spotlight: dims everything outside the current slide; follows the camera without React renders.
  useEffect(() => {
    const el = spot.current;
    if (!slides || !el) return;
    const r = slides[index].rect;
    const place = () => {
      const a = rt.camera.worldToScreen({ x: r.x, y: r.y });
      const z = rt.camera.value.zoom;
      el.style.transform = `translate3d(${a.x - 10}px, ${a.y - 10}px, 0)`;
      el.style.width = `${r.w * z + 20}px`;
      el.style.height = `${r.h * z + 20}px`;
    };
    place();
    return rt.camera.subscribe(place);
  }, [rt, slides, index]);

  const start = useCallback(async () => {
    const list = buildSlides(boardElements(rt), elementText);
    if (!list.length || document.documentElement.dataset.presenting) return;
    selection.clear();
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.documentElement.dataset.presenting = "1";
    await nextFrame(); // the header is gone: let the viewport resize before framing
    saved.current = { ...rt.camera.value };
    setSlides(list);
    setIndex(0);
    void flyToSlide(rt, list[0], 1100);
  }, [rt]);

  const stop = useCallback(() => {
    delete document.documentElement.dataset.presenting;
    setSlides(null);
    const back = saved.current;
    saved.current = null;
    if (back) void nextFrame().then(() => rt.camera.flyTo(back, reducedMotion() ? 0 : 700));
  }, [rt]);

  const go = useCallback(
    (i: number) => {
      if (!slides) return;
      const next = Math.max(0, Math.min(slides.length - 1, i));
      setIndex(next);
      void flyToSlide(rt, slides[next]);
    },
    [rt, slides],
  );

  useEffect(() => {
    const onPresent = () => void start();
    window.addEventListener(PRESENT_EVENT, onPresent);
    return () => window.removeEventListener(PRESENT_EVENT, onPresent);
  }, [start]);

  useEffect(() => {
    if (!autoStart) return;
    const id = requestAnimationFrame(() => void start());
    return () => cancelAnimationFrame(id);
  }, [autoStart, start]);

  // Leaving the board while presenting must not leave the chrome hidden.
  useEffect(() => () => void delete document.documentElement.dataset.presenting, []);

  useEffect(() => {
    if (!slides) return;
    // Capture phase on window: runs before the canvas keyboard, so nothing pans, nudges or creates.
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if (["z", "y", "k", "a", "d", "x", "v", "l"].includes(e.key.toLowerCase())) e.preventDefault();
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      if (e.key === "Escape") return stop();
      if (NEXT.has(e.key)) go(index + (e.shiftKey && e.key === " " ? -1 : 1));
      else if (PREV.has(e.key)) go(index - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(slides.length - 1);
      else if (e.key === "v" || e.key === "V") setViewfinder((v) => !v);
      else if ((e.key === "l" || e.key === "L") && viewfinder) setLetterbox((v) => !v);
      else return;
      e.preventDefault();
    };
    const block = (e: Event) => e.stopPropagation();
    const onResize = () => void flyToSlide(rt, slides[index], 0);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", block, true);
    window.addEventListener("paste", block, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", block, true);
      window.removeEventListener("paste", block, true);
      window.removeEventListener("resize", onResize);
    };
  }, [slides, index, go, stop, rt, viewfinder]);

  if (!slides) {
    if (!button) return null;
    return (
      <button
        data-chrome
        onClick={() => void start()}
        title="Present (sections become slides)"
        className={`anim-rise absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] flex h-11 items-center gap-2 rounded-[var(--radius)] border border-border bg-bg-elev/90 px-3 text-fg-muted shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-95 max-sm:bottom-auto max-sm:right-[max(0.75rem,env(safe-area-inset-right))] max-sm:top-3 max-sm:w-11 max-sm:justify-center max-sm:border-transparent max-sm:bg-brand max-sm:px-0 max-sm:text-white ${hasSelection ? "max-sm:hidden" : ""}`}
        style={{ ["--d" as string]: "260ms" }}
      >
        <PlayGlyph />
        <span className="label-caps max-sm:sr-only">Present</span>
      </button>
    );
  }

  const slide = slides[index];
  return (
    <div data-present-ui className="fixed inset-0 z-40">
      <div
        aria-hidden
        className="absolute inset-0 cursor-pointer touch-none"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
          else if (Math.abs(dy) > 40) go(index + (dy < 0 ? 1 : -1));
          else if (Math.hypot(dx, dy) < 10) go(index + 1);
        }}
        onWheel={(e) => e.stopPropagation()}
      />
      <div
        ref={spot}
        aria-hidden
        className="anim-fade pointer-events-none absolute left-0 top-0 rounded-[6px] shadow-[0_0_0_200vmax_oklch(0.1_0.004_22/0.92)] [container-type:size]"
      >
        {viewfinder && <Viewfinder scene={index + 1} of={slides.length} letterbox={letterbox} />}
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-white/5">
        <div
          className="h-full origin-left bg-accent transition-transform duration-700 ease-cine"
          style={{ transform: `scaleX(${(index + 1) / slides.length})` }}
        />
      </div>
      <div
        role="toolbar"
        aria-label="Presenter"
        className="anim-rise-sm absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 flex w-[min(30rem,calc(100vw-1.5rem))] -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-bg-elev/85 p-1 shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur"
      >
        <button
          className={roundBtn}
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label="Previous slide"
          title="Previous (←)"
        >
          <Chevron flip />
        </button>
        <p aria-live="polite" className="flex min-w-0 flex-1 items-baseline justify-center gap-2 px-2 text-sm">
          <span data-testid="slide-counter" className="shrink-0 font-medium tabular-nums text-fg">
            {index + 1} / {slides.length}
          </span>
          <span className="text-fg-faint">·</span>
          <span key={slide.id} className="anim-fade min-w-0 truncate font-serif italic text-fg-muted">
            {slide.title || "Untitled"}
          </span>
        </p>
        <button
          className={roundBtn}
          onClick={() => go(index + 1)}
          disabled={index === slides.length - 1}
          aria-label="Next slide"
          title="Next (→ or Space)"
        >
          <Chevron />
        </button>
        <span className="mx-1 h-5 w-px bg-border" />
        {viewfinder && (
          <button
            className={`${roundBtn} label-caps w-auto px-2 text-[10.5px] max-sm:hidden ${letterbox ? "text-fg" : ""}`}
            onClick={() => setLetterbox((v) => !v)}
            aria-pressed={letterbox}
            aria-label="Letterbox 2.39"
            title="Letterbox 2.39:1 (L)"
          >
            2.39
          </button>
        )}
        <button
          className={`${roundBtn} ${viewfinder ? "text-fg" : ""}`}
          onClick={() => setViewfinder((v) => !v)}
          aria-pressed={viewfinder}
          aria-label="Viewfinder"
          title="Director's viewfinder (V)"
        >
          <ViewfinderGlyph />
        </button>
        <button className={roundBtn} onClick={stop} aria-label="Exit presenter" title="Exit (Esc)">
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

const roundBtn =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90 disabled:pointer-events-none disabled:opacity-30";

/**
 * Director's viewfinder over the current slide: corner brackets, centre cross, optional 2.39 letterbox,
 * REC + running timecode above the frame, scene counter top-right. Sized by the spotlight (a size container).
 */
function Viewfinder({ scene, of, letterbox }: { scene: number; of: number; letterbox: boolean }) {
  const clock = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const t0 = performance.now();
    return clock.current ? tick(clock.current, (now) => timecode(now - t0)) : undefined;
  }, []);
  const bar = "absolute inset-x-0 bg-bg transition-[height] duration-500 ease-cine";
  const barH = letterbox ? "max(0px, calc((100cqh - 100cqw / 2.39) / 2))" : "0px";
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <div data-viewfinder className="anim-fade absolute inset-0 text-fg">
      <div className={`${bar} top-0`} style={{ height: barH }} />
      <div className={`${bar} bottom-0`} style={{ height: barH }} />
      {CORNERS.map((c) => (
        <span key={c} className="absolute h-6 w-6" style={bracket(c)} />
      ))}
      <span className="absolute left-1/2 top-1/2 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-fg/40" />
      <span className="absolute left-1/2 top-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-fg/40" />
      <p className="label-caps absolute bottom-full left-0 mb-2 flex items-center gap-2 whitespace-nowrap text-[10.5px] text-fg-muted">
        <span className="flex items-center gap-1.5 text-accent">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" />
          Rec
        </span>
        <span ref={clock} data-timecode className="font-display tabular-nums tracking-normal text-fg" />
      </p>
      <p className="label-caps absolute bottom-full right-0 mb-2 whitespace-nowrap text-[10.5px] tabular-nums text-fg-muted">
        Sc {p(scene)} / {p(of)}
      </p>
    </div>
  );
}

const CORNERS = ["tl", "tr", "bl", "br"] as const;
const bracket = (c: (typeof CORNERS)[number]): React.CSSProperties => {
  const line = "1.5px solid color-mix(in oklch, var(--fg) 60%, transparent)";
  return {
    [c[0] === "t" ? "top" : "bottom"]: 0,
    [c[1] === "l" ? "left" : "right"]: 0,
    [c[0] === "t" ? "borderTop" : "borderBottom"]: line,
    [c[1] === "l" ? "borderLeft" : "borderRight"]: line,
  };
};

function ViewfinderGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4M12 10v4M10 12h4"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Chevron({ flip = false }: { flip?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
      <path d="M3 1.8v8.4L10 6z" fill="currentColor" />
    </svg>
  );
}
