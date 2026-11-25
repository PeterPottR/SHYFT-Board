"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { ConnectorRecord, ElementRecord } from "@/core/board/records";
import { useDoc } from "@/state/workspace";
import { connectorGeometry } from "./connectorPath";
import type { Rect } from "./geometry";
import { useCanvas } from "./runtime";
import { useInteraction, useSelection } from "./stores";

/** All connectors of the board in one world-space SVG. Follows cards live during drags and resizes. */
export function ConnectorLayer() {
  const { boardId } = useCanvas();
  const connectors = useDoc(useShallow((s) => Object.values(s.connectors).filter((c) => c.boardId === boardId)));
  const elements = useDoc((s) => s.elements);
  const drag = useInteraction((s) => s.drag);
  const resize = useInteraction((s) => s.resize);
  const draft = useInteraction((s) => s.connectorDraft);
  const selected = useSelection((s) => s.connectorIds);

  const rectOf = useMemo(
    () =>
      (el: ElementRecord): Rect => {
        if (resize?.id === el.id) return resize.rect;
        if (drag?.ids.has(el.id)) return { x: el.x + drag.dx, y: el.y + drag.dy, w: el.w, h: el.h };
        return el;
      },
    [drag, resize],
  );

  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" style={{ zIndex: 500 }}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--fg-muted)" />
        </marker>
        <marker id="arrow-sel" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--accent)" />
        </marker>
      </defs>
      {connectors.map((c) => {
        const a = elements[c.fromId];
        const b = elements[c.toId];
        if (!a || !b) return null;
        return <ConnectorPath key={c.id} c={c} from={rectOf(a)} to={rectOf(b)} selected={selected.has(c.id)} />;
      })}
      {draft && elements[draft.fromId] && (
        <path
          d={
            connectorGeometry(
              rectOf(elements[draft.fromId]),
              draft.targetId && elements[draft.targetId] ? rectOf(elements[draft.targetId]) : draft.to,
              true,
            ).d
          }
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeDasharray="6 6"
          markerEnd="url(#arrow-sel)"
        />
      )}
    </svg>
  );
}

function ConnectorPath({ c, from, to, selected }: { c: ConnectorRecord; from: Rect; to: Rect; selected: boolean }) {
  const g = connectorGeometry(from, to, c.curved);
  return (
    <g>
      <path
        d={g.d}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        className="pointer-events-stroke cursor-pointer"
        style={{ pointerEvents: "stroke" }}
        data-connector-id={c.id}
      />
      <path
        d={g.d}
        fill="none"
        stroke={selected ? "var(--accent)" : "var(--fg-muted)"}
        strokeWidth={selected ? 2.5 : 1.75}
        strokeDasharray={c.style === "dashed" ? "7 6" : undefined}
        strokeLinecap="round"
        markerEnd={selected ? "url(#arrow-sel)" : "url(#arrow)"}
      />
      {c.label && (
        <text x={g.mid.x} y={g.mid.y - 6} textAnchor="middle" className="fill-fg-muted text-[12px]">
          {c.label}
        </text>
      )}
    </g>
  );
}
