"use client";

import { TAG_COLORS } from "../shared/colors";
import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import { SECTION_HEADER, type SectionContent } from "./model";

export function SectionView({ element, editing, lod }: ElementRenderProps) {
  const { title } = element.content as SectionContent;
  const tint = TAG_COLORS[element.color === "none" ? "gray" : element.color];
  return (
    <div className="h-full rounded-[12px] border" style={{ borderColor: `${tint}55`, background: `${tint}0d` }}>
      <div
        data-title-region
        className="flex items-center rounded-t-[11px] px-5 font-semibold uppercase tracking-[0.16em] text-bg"
        style={{ height: SECTION_HEADER, background: tint, fontSize: lod === "low" ? 28 : 12 }}
      >
        {editing ? (
          <EditableText elementId={element.id} field="title" value={title} multiline={false} className="text-bg" />
        ) : (
          <span className="truncate">{title || "Section"}</span>
        )}
      </div>
    </div>
  );
}
