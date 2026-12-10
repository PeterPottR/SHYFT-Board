"use client";

import { useShallow } from "zustand/react/shallow";
import { elementRegistry } from "@/elements/registry";
import { useDoc } from "@/state/workspace";
import { union } from "./geometry";
import { useZoom } from "./runtime";
import { useInteraction, useSelection } from "./stores";

const CORNERS = ["nw", "ne", "sw", "se"] as const;
const CORNER_NAMES = { nw: "top-left", ne: "top-right", sw: "bottom-left", se: "bottom-right" } as const;

/** Selection bounds and the resize handle (world space, handles kept at constant screen size). */
export function SelectionOverlay() {
  const ids = useSelection((s) => s.ids);
  const editing = useSelection((s) => s.editingId);
  const rects = useDoc(useShallow((s) => ids.map((id) => s.elements[id]).filter(Boolean)));
  const drag = useInteraction((s) => s.drag);
  const resize = useInteraction((s) => s.resize);
  const zoom = useZoom();
  if (!rects.length || editing) return null;

  const shown = rects.map((r) =>
    resize?.id === r.id ? { ...resize.rect } : drag?.ids.has(r.id) ? { x: r.x + drag.dx, y: r.y + drag.dy, w: r.w, h: r.h } : r,
  );
  const b = union(shown)!;
  const single = rects.length === 1 ? rects[0] : null;
  const caps = single ? elementRegistry.find(single.type)?.handler.capabilities : undefined;
  const resizable = single && !single.locked && caps?.resizable;
  const frame = caps?.childLayout === "free";
  const s = 1 / zoom;
  const pad = 6 * s;

  return (
    <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 5e7 }}>
      {rects.length > 1 && (
        <div
          className="anim-fade absolute rounded-[8px] border border-dashed border-accent/70"
          style={{ left: b.x - pad, top: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2, borderWidth: s }}
        />
      )}
      {resizable &&
        !drag &&
        // Sections resize from all four corners; everything else from the bottom-right one.
        (frame ? CORNERS : (["se"] as const)).map((c) => (
          <div
            key={c}
            data-resize-handle={single.id}
            data-corner={c}
            aria-label={`Resize from ${CORNER_NAMES[c]} corner`}
            className={`resize-hit pointer-events-auto absolute ${c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"} rounded-full border-bg bg-accent shadow`}
            style={{
              left: (c.endsWith("w") ? b.x : b.x + b.w) - 7 * s,
              top: (c.startsWith("n") ? b.y : b.y + b.h) - 7 * s,
              width: 14 * s,
              height: 14 * s,
              borderWidth: 2 * s,
            }}
          />
        ))}
    </div>
  );
}

/** Alignment guides while dragging. */
export function Guides() {
  const guides = useInteraction((s) => s.guides);
  const zoom = useZoom();
  if (!guides.length) return null;
  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" style={{ zIndex: 5e7 + 1 }}>
      {guides.map((g, i) =>
        g.axis === "x" ? (
          <line key={i} x1={g.at} x2={g.at} y1={g.from - 20} y2={g.to + 20} stroke="var(--accent)" strokeWidth={1 / zoom} />
        ) : (
          <line key={i} y1={g.at} y2={g.at} x1={g.from - 20} x2={g.to + 20} stroke="var(--accent)" strokeWidth={1 / zoom} />
        ),
      )}
    </svg>
  );
}

/** Screen-space marquee rectangle. */
export function Marquee() {
  const m = useInteraction((s) => s.marquee);
  if (!m) return null;
  return (
    <div
      className="pointer-events-none absolute rounded-[2px] border border-accent/80 bg-accent/[0.08]"
      style={{ left: m.x, top: m.y, width: m.w, height: m.h, zIndex: 10 }}
    />
  );
}
