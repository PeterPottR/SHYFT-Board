"use client";

import { useEffect, useState } from "react";
import { createElementAt } from "@/canvas/actions";
import type { Point } from "@/canvas/geometry";
import { openImagePicker } from "@/canvas/keyboard";
import { useCanvas } from "@/canvas/runtime";
import { elementRegistry } from "@/elements/registry";
import { OPEN_PALETTE_EVENT } from "../command/CommandPalette";
import { Icon } from "./icons";
import { DEAD_ZONE, INNER_R, OUTER_R, RING_SPLIT, pickSlot, slotOffset, type Slot } from "./toolWheelMath";

type Tool = { id: string; label: string; icon: string; shortcut?: string; run: (at: Point) => void };
type Wheel = {
  /** Where the press happened (client px): a flick is measured from here. */
  origin: Point;
  /** Where the wheel is drawn: the origin, pulled in from the screen edges. */
  center: Point;
  /** Board point new cards land on. */
  at: Point;
  /** "drag": release picks (marking menu). "click": opened without a flick, stays open for a click. */
  mode: "drag" | "click";
};

const SVG_BOX = (OUTER_R + 40) * 2;
const SEARCH_ICON = "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 100-13M15.5 15.5L20 20";

/**
 * Tool wheel (marking menu, as in Maya / Blender pie menus): ⌘ (Ctrl) + right-press on the board opens it around the
 * cursor; flick toward a tool and release to drop that card where you pressed. Press and release without moving keeps
 * it open for a normal click. Inner ring: core cards + search; outer ring: film tools. Replaces the bottom toolbar on
 * mouse / trackpad (the toolbar stays on touch screens, which have no right-click).
 */
/** Inner ring: core cards + search. Outer ring: film tools (toolbar orders 10–19, the old "Film ▾" group). */
function buildRings(rt: ReturnType<typeof useCanvas>): Tool[][] {
  const types = elementRegistry
    .list()
    .filter((t) => t.view.toolbar)
    .sort((a, b) => a.view.toolbar!.order - b.view.toolbar!.order);
  const toTool = (t: (typeof types)[number]): Tool => ({
    id: t.handler.type,
    label: t.handler.label,
    icon: t.view.toolbar!.icon,
    shortcut: t.view.shortcut,
    run: (at) =>
      t.handler.type === "image" ? openImagePicker(rt, at) : void createElementAt(rt, t.handler.type, at, { avoidOverlap: true }),
  });
  const isFilm = (t: (typeof types)[number]) => t.view.toolbar!.order >= 10 && t.view.toolbar!.order < 20;
  return [
    [
      ...types.filter((t) => !isFilm(t)).map(toTool),
      { id: "search", label: "Search", icon: "", shortcut: "⌘K", run: () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT)) },
    ],
    types.filter(isFilm).map(toTool),
  ];
}

type View = { wheel: Wheel; active: Slot | null; aim: Point | null };

export function ToolWheel() {
  const rt = useCanvas();
  const [view, setView] = useState<View | null>(null);
  const rings = buildRings(rt);

  useEffect(() => {
    const rings = buildRings(rt);
    const [nIn, nOut] = [rings[0].length, rings[1].length];
    let cur: View | null = null; // mirror of `view` for the listeners
    const set = (v: View | null) => {
      cur = v;
      setView(v);
    };
    // A flick is measured from where it started; once open for clicking, from the drawn hub (they differ near edges).
    const offset = (e: MouseEvent, w: Wheel) => {
      const from = w.mode === "drag" ? w.origin : w.center;
      return { x: e.clientX - from.x, y: e.clientY - from.y };
    };
    const pick = (slot: Slot | null) => {
      const w = cur?.wheel;
      set(null);
      if (w && slot) rings[slot.ring][slot.index]?.run(w.at);
    };
    const open = (e: MouseEvent, mode: Wheel["mode"]) => {
      const vp = document.querySelector<HTMLElement>("[data-canvas-viewport]");
      if (!vp || rt.readOnly || document.documentElement.hasAttribute("data-presenting")) return false;
      if (!vp.contains(e.target as Node) || (e.target as Element).closest("[data-chrome]")) return false;
      const r = vp.getBoundingClientRect();
      const pad = OUTER_R + 30;
      const clamp = (v: number, hi: number) => (pad > hi - pad ? hi / 2 : Math.min(hi - pad, Math.max(pad, v)));
      set({
        wheel: {
          origin: { x: e.clientX, y: e.clientY },
          center: { x: clamp(e.clientX, innerWidth), y: clamp(e.clientY, innerHeight) },
          at: rt.camera.screenToWorld({ x: e.clientX - r.left, y: e.clientY - r.top }),
          mode,
        },
        active: null,
        aim: null,
      });
      return true;
    };

    const onDown = (e: PointerEvent) => {
      if (cur) {
        // Any press while open picks what the pointer aims at (pressing a tool aims at it); in drag mode it cancels.
        e.preventDefault();
        e.stopPropagation();
        if (cur.wheel.mode === "drag") return pick(null);
        const hit = (e.target as Element).closest<HTMLElement>("[data-slot]")?.dataset.slot?.split(":").map(Number);
        const o = offset(e, cur.wheel);
        return pick(hit ? { ring: hit[0] as 0 | 1, index: hit[1] } : pickSlot(o.x, o.y, nIn, nOut));
      }
      if (e.button !== 2 || !(e.metaKey || e.ctrlKey)) return;
      if (open(e, "drag")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!cur) return;
      const o = offset(e, cur.wheel);
      set({ ...cur, aim: o, active: pickSlot(o.x, o.y, nIn, nOut) });
    };
    const onUp = (e: PointerEvent) => {
      if (!cur || cur.wheel.mode !== "drag" || e.button !== 2) return;
      const o = offset(e, cur.wheel);
      if (Math.hypot(o.x, o.y) >= DEAD_ZONE) pick(pickSlot(o.x, o.y, nIn, nOut));
      else set({ ...cur, wheel: { ...cur.wheel, mode: "click" } });
    };
    const onContext = (e: MouseEvent) => {
      if (cur) return e.preventDefault();
      // macOS Ctrl-click arrives as a context menu without a right-button press: open in click mode.
      if ((e.metaKey || e.ctrlKey) && open(e, "click")) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && cur) {
        e.stopPropagation();
        set(null);
      }
    };
    const onBlur = () => cur && set(null);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("contextmenu", onContext, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      setView(null); // a new runtime gets fresh listeners; never leave a wheel drawn that nothing listens to
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("contextmenu", onContext, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [rt]);

  if (!view) return null;
  const { wheel, active, aim: pointer } = view;
  const hot = active && rings[active.ring][active.index];
  const reach = pointer ? Math.min(Math.hypot(pointer.x, pointer.y), active?.ring ? OUTER_R : INNER_R) : 0;
  const angle = pointer ? Math.atan2(pointer.y, pointer.x) : 0;

  return (
    <div className="fixed inset-0 z-50" data-chrome onContextMenu={(e) => e.preventDefault()}>
      <div role="menu" aria-label="Tools" className="tool-wheel absolute" style={{ left: wheel.center.x, top: wheel.center.y }}>
        {/* Dot-matrix rings and the aim line. */}
        {/* Centred on the hub; a zero-size SVG is not painted, so it gets the full wheel box. */}
        <svg
          className="pointer-events-none absolute overflow-visible"
          width={SVG_BOX}
          height={SVG_BOX}
          viewBox={`${-SVG_BOX / 2} ${-SVG_BOX / 2} ${SVG_BOX} ${SVG_BOX}`}
          style={{ left: -SVG_BOX / 2, top: -SVG_BOX / 2 }}
          aria-hidden
        >
          <circle r={RING_SPLIT} className="wheel-ring-bg" />
          <circle r={INNER_R} className="wheel-dots" />
          {rings[1].length > 0 && <circle r={OUTER_R} className="wheel-dots wheel-dots-outer" />}
          {reach > DEAD_ZONE && (
            <line
              x1={Math.cos(angle) * DEAD_ZONE}
              y1={Math.sin(angle) * DEAD_ZONE}
              x2={Math.cos(angle) * reach}
              y2={Math.sin(angle) * reach}
              stroke="var(--brand)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}
        </svg>
        {rings.map((ring, r) =>
          ring.map((t, i) => {
            const o = slotOffset(i, ring.length, r ? OUTER_R : INNER_R);
            const on = active?.ring === r && active.index === i;
            return (
              <button
                key={t.id}
                role="menuitem"
                data-slot={`${r}:${i}`}
                title={`${t.label}${t.shortcut && t.id !== "search" ? ` (${t.shortcut.toUpperCase()})` : ""}`}
                aria-label={t.id === "search" ? "Command palette" : t.label}
                tabIndex={-1} /* pointer-only: presses are picked by the window listener; keys have N, H, ⌘K… */
                className={`wheel-item ${r ? "wheel-item-outer" : ""} ${on ? "is-on" : ""}`}
                style={{
                  ["--x" as string]: `${o.x}px`,
                  ["--y" as string]: `${o.y}px`,
                  ["--i" as string]: r ? ring.length + i : i,
                }}
              >
                {t.icon ? (
                  <Icon name={t.icon} size={r ? 18 : 20} />
                ) : (
                  <svg
                    width={20}
                    height={20}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    aria-hidden
                  >
                    <path d={SEARCH_ICON} />
                  </svg>
                )}
              </button>
            );
          }),
        )}
        {/* Hub: names the aimed tool in dot-matrix, its key in mono. */}
        <div className="wheel-hub" aria-live="polite">
          {hot ? (
            <>
              <span className="font-display text-[15px] font-extrabold uppercase leading-none tracking-[0.04em]">
                {hot.label}
              </span>
              {hot.shortcut && <kbd className="mt-1 text-[10px] uppercase text-fg-faint">{hot.shortcut}</kbd>}
            </>
          ) : (
            <span className="label-caps text-fg-faint">{rings[1].length ? "Flick" : "Tools"}</span>
          )}
          <span className="wheel-hub-dot" />
        </div>
      </div>
    </div>
  );
}
