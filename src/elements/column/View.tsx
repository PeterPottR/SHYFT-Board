"use client";

import { useInteraction } from "@/canvas/stores";
import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import { COLUMN, type ColumnContent } from "./model";

export function ColumnView({ element, editing }: ElementRenderProps) {
  const { title, childIds } = element.content as ColumnContent;
  const dropping = useInteraction((s) => s.dropTarget?.containerId === element.id);
  return (
    <div
      className={`h-full rounded-[8px] border transition-[border-color,background-color] duration-300 ease-cine ${dropping ? "border-accent/70 bg-accent/[0.07]" : "border-border bg-fg/[0.025]"}`}
    >
      <div
        data-title-region
        className="flex items-center gap-2 px-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-muted"
        style={{ height: COLUMN.header }}
      >
        {editing ? (
          <EditableText elementId={element.id} field="title" value={title} placeholder="Column" multiline={false} />
        ) : (
          <span className="truncate">{title || "Column"}</span>
        )}
        <span key={childIds.length} className="anim-fade ml-auto tabular-nums text-fg-faint">
          {String(childIds.length).padStart(2, "0")}
        </span>
      </div>
      {childIds.length === 0 && <div className="px-4 text-xs text-fg-faint">Drop cards here</div>}
    </div>
  );
}
