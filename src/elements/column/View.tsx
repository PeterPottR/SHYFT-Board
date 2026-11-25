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
      className={`h-full rounded-[14px] border transition-colors ${dropping ? "border-accent/70 bg-accent/[0.06]" : "border-border bg-white/[0.025]"}`}
    >
      <div
        className="flex items-center gap-2 px-4 text-[13px] font-semibold uppercase tracking-wide text-fg-muted"
        style={{ height: COLUMN.header }}
      >
        {editing ? (
          <EditableText elementId={element.id} field="title" value={title} placeholder="Column" multiline={false} />
        ) : (
          <span className="truncate">{title || "Column"}</span>
        )}
        <span className="ml-auto text-fg-faint">{childIds.length}</span>
      </div>
      {childIds.length === 0 && <div className="px-4 text-xs text-fg-faint">Drop cards here</div>}
    </div>
  );
}
