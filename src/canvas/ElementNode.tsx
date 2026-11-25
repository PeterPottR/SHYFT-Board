"use client";

import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { TAG_COLORS } from "@/elements/shared/colors";
import { elementRegistry } from "@/elements/registry";
import { useDoc } from "@/state/workspace";
import { useLod } from "./runtime";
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
  const shift = useInteraction((s) => s.shift.get(id) ?? 0);
  const resize = useInteraction((s) => (s.resize?.id === id ? s.resize.rect : null));
  const lod = useLod();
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
      className={`el-node group absolute left-0 top-0 ${view.card ? "rounded-[12px] bg-bg-elev-2 shadow-[0_6px_24px_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.04)_inset]" : "rounded-[12px]"} ${
        dragging || resize ? "" : "transition-[transform,width,height] duration-200 ease-[cubic-bezier(.2,.8,.2,1)]"
      }`}
      style={{
        width: r.w,
        height: r.h,
        transform: `translate3d(${r.x + dx}px, ${r.y + dy + shift}px, 0)`,
        zIndex: (isFrame ? 0 : handler.capabilities.containsChildren ? 1000 : 2000) + el.z + (dragging ? 100000 : 0),
        boxShadow: selected ? `0 0 0 ${2}px var(--accent)` : undefined,
        opacity: dragging ? 0.92 : 1,
        willChange: dragging ? "transform" : undefined,
      }}
    >
      {tag && view.card && (
        <div className="pointer-events-none absolute inset-y-3 left-0 w-[3px] rounded-r" style={{ background: tag }} />
      )}
      <view.Render element={el} lod={lod} editing={editing} />
      {el.createdBy === "ai" && (
        <span className="pointer-events-none absolute -top-2 right-2 rounded-full bg-accent px-1.5 py-px text-[10px] font-bold text-black">
          AI
        </span>
      )}
      {el.locked && lod !== "low" && (
        <span className="pointer-events-none absolute bottom-1.5 right-2 text-[11px] text-fg-faint" aria-label="Locked">
          ●
        </span>
      )}
      {handler.capabilities.connectable && !el.locked && lod !== "low" && <ConnectorHandles />}
    </div>
  );
});

/** Edge dots that start a connector drag; shown on hover via CSS, no React state. */
function ConnectorHandles() {
  const dot =
    "conn-handle absolute h-3 w-3 rounded-full border-2 border-bg bg-accent opacity-0 transition-opacity group-hover:opacity-100 hover:scale-125";
  return (
    <>
      <span data-conn-handle className={`${dot} -top-1.5 left-1/2 -translate-x-1/2 cursor-crosshair`} />
      <span data-conn-handle className={`${dot} -bottom-1.5 left-1/2 -translate-x-1/2 cursor-crosshair`} />
      <span data-conn-handle className={`${dot} -left-1.5 top-1/2 -translate-y-1/2 cursor-crosshair`} />
      <span data-conn-handle className={`${dot} -right-1.5 top-1/2 -translate-y-1/2 cursor-crosshair`} />
    </>
  );
}
