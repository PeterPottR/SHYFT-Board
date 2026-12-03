"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraState } from "@/canvas/camera";
import { viewCenter } from "@/canvas/keyboard";
import { useCanvas } from "@/canvas/runtime";
import { selection } from "@/canvas/stores";
import { getWorkspace, useDoc } from "@/state/workspace";
import { Icon } from "../chrome/icons";
import { isTypingTarget } from "../chrome/useGlobalShortcuts";
import { boardElements, elementText, flyToSlide, PRESENT_EVENT } from "./Presenter";
import { focusSection } from "./sectionOrder";
import { tick, timecode } from "./timecode";

export const BRAINSTORM_EVENT = "shyft:brainstorm";

const SPRINTS = [5, 10, 15] as const;

// Chrome hides like in the presenter, but the board stays editable and the palette (a <dialog>) still opens.
const HIDE_CHROME = `html[data-brainstorm] header,
html[data-brainstorm] [data-chrome],
html[data-brainstorm] [data-canvas-viewport] ~ :not([data-present-ui]):not(dialog) { display: none !important; }`;

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * Brainstorm ("writers' room") mode, ⌘. / Ctrl+. or the palette: hides the chrome, spotlights the section
 * holding the selection (or the one in view) while editing stays on, and offers a 5/10/15-minute sprint timer.
 * Esc (outside a text field) or ⌘. again exits and restores the camera.
 */
export function Brainstorm() {
  const rt = useCanvas();
  const [focus, setFocus] = useState<string | null | undefined>(undefined); // undefined = off, null = no section
  const saved = useRef<CameraState | null>(null);
  const spot = useRef<HTMLDivElement>(null);
  const active = focus !== undefined;

  const start = useCallback(async () => {
    const root = document.documentElement;
    if (rt.readOnly || root.dataset.presenting || root.dataset.brainstorm) return;
    const els = getWorkspace().bus.state.elements;
    const s = focusSection(els, boardElements(rt).map((e) => e.id), selection.get().ids, viewCenter(rt));
    saved.current = { ...rt.camera.value };
    root.dataset.brainstorm = "1";
    setFocus(s?.id ?? null);
    await nextFrame(); // header gone: let the viewport resize before framing
    if (s) void flyToSlide(rt, { rect: s }, reducedMotion() ? 0 : 700);
  }, [rt]);

  const stop = useCallback(
    (restore = true) => {
      delete document.documentElement.dataset.brainstorm;
      setFocus(undefined);
      const back = saved.current;
      saved.current = null;
      if (back && restore) void nextFrame().then(() => rt.camera.flyTo(back, reducedMotion() ? 0 : 600));
    },
    [rt],
  );

  useEffect(() => {
    const toggle = () => (document.documentElement.dataset.brainstorm ? stop() : void start());
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "." && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      } else if (e.key === "Escape" && document.documentElement.dataset.brainstorm && !isTypingTarget(e.target)) {
        stop();
      }
    };
    const onPresent = () => document.documentElement.dataset.brainstorm && stop(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener(BRAINSTORM_EVENT, toggle);
    window.addEventListener(PRESENT_EVENT, onPresent);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener(BRAINSTORM_EVENT, toggle);
      window.removeEventListener(PRESENT_EVENT, onPresent);
    };
  }, [start, stop]);

  // Leaving the board mid-session must not leave the chrome hidden.
  useEffect(() => () => void delete document.documentElement.dataset.brainstorm, []);

  // Spotlight follows the camera and the section itself (it can be moved or resized while brainstorming).
  useEffect(() => {
    const el = spot.current;
    if (!focus || !el) return;
    const place = () => {
      const r = getWorkspace().bus.state.elements[focus];
      if (!r) return void (el.style.display = "none");
      const a = rt.camera.worldToScreen({ x: r.x, y: r.y });
      const z = rt.camera.value.zoom;
      el.style.display = "";
      el.style.transform = `translate3d(${a.x - 10}px, ${a.y - 10}px, 0)`;
      el.style.width = `${r.w * z + 20}px`;
      el.style.height = `${r.h * z + 20}px`;
    };
    place();
    const offCam = rt.camera.subscribe(place);
    const offDoc = useDoc.subscribe((s, prev) => s.elements[focus] !== prev.elements[focus] && place());
    return () => {
      offCam();
      offDoc();
    };
  }, [rt, focus]);

  const title = useDoc((s) => {
    const e = focus ? s.elements[focus] : undefined;
    return e ? elementText(e) : "";
  });

  if (!active) return null;
  return (
    <div data-present-ui className="pointer-events-none absolute inset-0 z-30">
      <style>{HIDE_CHROME}</style>
      {focus && (
        <div
          ref={spot}
          aria-hidden
          className="anim-fade absolute left-0 top-0 rounded-[6px] shadow-[0_0_0_200vmax_oklch(0.1_0.004_22/0.72)] outline outline-1 outline-offset-0 outline-accent/40"
        />
      )}
      <div
        role="toolbar"
        aria-label="Brainstorm"
        className="anim-rise-sm pointer-events-auto absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 flex h-12 w-max max-w-[calc(100vw-1.5rem)] pointer-coarse:h-14 -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-bg-elev/90 py-1 pl-4 pr-1 shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur"
      >
        <span className="label-caps flex shrink-0 items-center gap-2 text-[10.5px] text-fg-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          Brainstorm
        </span>
        {title && (
          <>
            <span className="px-1 text-fg-faint">·</span>
            <span className="min-w-0 max-w-[14rem] truncate font-serif text-[15px] italic text-fg max-sm:hidden">{title}</span>
          </>
        )}
        <span className="mx-2 h-5 w-px shrink-0 bg-border" />
        <SprintTimer />
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <button
          onClick={() => stop()}
          aria-label="Exit brainstorm"
          title="Exit (Esc)"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-muted pointer-coarse:h-11 pointer-coarse:w-11 transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

/** 5 / 10 / 15-minute sprint as a counting-down edit-suite timecode; silent, it just turns red at zero. */
function SprintTimer() {
  const [sprint, setSprint] = useState<{ end: number; done: boolean } | null>(null);
  const clock = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!sprint || !clock.current) return;
    if (sprint.done) return void (clock.current.textContent = timecode(0));
    const stopTick = tick(clock.current, (now) => timecode(sprint.end - now));
    const t = setTimeout(() => setSprint({ ...sprint, done: true }), Math.max(0, sprint.end - performance.now()));
    return () => {
      stopTick();
      clearTimeout(t);
    };
  }, [sprint]);

  if (!sprint)
    return (
      <span className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Start a sprint">
        <span className="label-caps mr-1 text-[10.5px] text-fg-faint max-sm:hidden">Sprint</span>
        {SPRINTS.map((m) => (
          <button
            key={m}
            onClick={() => setSprint({ end: performance.now() + m * 60_000, done: false })}
            aria-label={`${m} minute sprint`}
            className="h-9 min-w-9 rounded-full px-2 text-[13px] pointer-coarse:h-11 pointer-coarse:min-w-11 tabular-nums text-fg-muted transition-colors duration-200 hover:bg-bg-elev-2 hover:text-fg"
          >
            {m}′
          </button>
        ))}
      </span>
    );

  return (
    <span className="flex shrink-0 items-center gap-1">
      <span
        ref={clock}
        data-testid="sprint-clock"
        role="timer"
        aria-label="Sprint time left"
        className={`font-display text-[15px] tabular-nums ${sprint.done ? "text-accent" : "text-fg"}`}
      />
      <button
        onClick={() => setSprint(null)}
        className="label-caps h-9 rounded-full px-2.5 pointer-coarse:h-11 text-[10.5px] text-fg-faint transition-colors duration-200 hover:bg-bg-elev-2 hover:text-fg"
      >
        {sprint.done ? "Again" : "Reset"}
      </button>
    </span>
  );
}
