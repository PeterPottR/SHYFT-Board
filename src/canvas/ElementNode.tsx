"use client";

import { memo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { TAG_COLORS } from "@/elements/shared/colors";
import { elementRegistry } from "@/elements/registry";
import { useDoc } from "@/state/workspace";
import { useCanvas, useLod } from "./runtime";
import { useInteraction, useSelection } from "./stores";

const ZERO: readonly [number, number] = [0, 0];

/**
 * One card on the canvas. Subscribes only to its own record and its own slice of transient state,
 * so dragging one card or editing one note never re-renders the rest of the board.
 */
export const ElementNode = memo(function ElementNode({ id }: { id: string }) {
  const el = useDoc((s) => s.elements[id]);
  const selected = useSelection((s) => s.set.has(id));
  const editing = useSelection((s) => s.editingId === id);
  const [dx, dy] = useInteraction(useShallow((s) => (s.drag?.ids.has(id) ? [s.drag.dx, s.drag.dy] : ZERO)));
  const pushed = useInteraction((s) => s.resize?.moves?.get(id) ?? null);
  const shift = useInteraction((s) => s.shift.get(id) ?? 0);
  const resize = useInteraction((s) => (s.resize?.id === id ? s.resize.rect : null));
  const lod = useLod();
  const { readOnly } = useCanvas();
  // Pop in only cards created moments ago (new, pasted, duplicated), not ones scrolled into view or loaded.
  const [fresh] = useState(() => !!el && Date.now() - Date.parse(el.createdAt) < 1200);
  if (!el) return null;

  const reg = elementRegistry.find(el.type);
  if (!reg) return null;
  const { view, handler } = reg;
  const r = resize ?? el;
  const dragging = dx !== 0 || dy !== 0;
  const isFrame = handler.capabilities.childLayout === "free";
  const tag = el.color !== "none" ? TAG_COLORS[el.color] : null;

  return (
    <div
      data-el-id={id}
      className={`el-node group absolute left-0 top-0 ${fresh ? "el-fresh" : ""} ${view.card ? "rounded-[8px] bg-bg-elev-2 shadow-[0_8px_28px_oklch(0_0_0/0.4),0_1px_0_oklch(1_0_0/0.04)_inset]" : "rounded-[8px]"} ${
        dragging || resize || pushed ? "" : "transition-[transform,width,height,box-shadow] duration-200 ease-cine"
      }`}
      style={{
        width: r.w,
        height: r.h,
        transform: `translate3d(${r.x + dx + (pushed?.dx ?? 0)}px, ${r.y + dy + shift + (pushed?.dy ?? 0)}px, 0)`,
        // Tiers far apart so z (which only grows) can never lift a column above its own cards.
        zIndex: (isFrame ? 0 : handler.capabilities.containsChildren ? 1e6 : 2e6) + el.z + (dragging ? 1e7 : 0),
        boxShadow: selected
          ? `0 0 0 2px var(--accent)${view.card ? ", 0 8px 28px oklch(0 0 0 / 0.4)" : ""}`
          : tag && view.card
            ? `0 0 0 1px ${tag}66, 0 8px 28px oklch(0 0 0 / 0.4)`
            : undefined,
        opacity: dragging ? 0.92 : 1,
        willChange: dragging ? "transform" : undefined,
      }}
    >
      {tag && !isFrame && (
        <span
          className="pointer-events-none absolute right-2 top-2 z-10 h-2 w-2 rounded-full ring-2 ring-bg"
          style={{ background: tag }}
        />
      )}
      <view.Render element={el} lod={lod} editing={editing} />
      {el.createdBy === "ai" && (
        <span className="label-caps pointer-events-none absolute -top-2 right-2 rounded-[3px] bg-brand px-1.5 py-px text-[9px] text-white">
          AI
        </span>
      )}
      {el.locked && lod !== "low" && (
        <span className="pointer-events-none absolute bottom-1.5 right-2 text-[11px] text-fg-faint" aria-label="Locked">
          ●
        </span>
      )}
      {handler.capabilities.connectable && !el.locked && !readOnly && lod !== "low" && <ConnectorHandles />}
    </div>
  );
});

/** Edge dots that start a connector drag; shown on hover via CSS, no React state. */
function ConnectorHandles() {
  const dot =
    "conn-handle absolute rounded-full border-bg bg-accent opacity-0 transition-[opacity,scale] duration-200 group-hover:opacity-100 hover:scale-125 cursor-crosshair";
  const off = "calc(-6px * var(--inv-zoom, 1))";
  return (
    <>
      <span data-conn-handle="top" className={`${dot} left-1/2 -translate-x-1/2`} style={{ top: off }} />
      <span data-conn-handle="bottom" className={`${dot} left-1/2 -translate-x-1/2`} style={{ bottom: off }} />
      <span data-conn-handle="left" className={`${dot} top-1/2 -translate-y-1/2`} style={{ left: off }} />
      <span data-conn-handle="right" className={`${dot} top-1/2 -translate-y-1/2`} style={{ right: off }} />
    </>
  );
}
