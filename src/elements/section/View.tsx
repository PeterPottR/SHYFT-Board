"use client";

import { TAG_COLORS } from "../shared/colors";
import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import { SECTION_HEADER, type SectionContent } from "./model";

export function SectionView({ element, editing, lod }: ElementRenderProps) {
  const { title } = element.content as SectionContent;
  const tint = TAG_COLORS[element.color === "none" ? "gray" : element.color];
  return (
    <div className="h-full rounded-[18px] border" style={{ borderColor: `${tint}55`, background: `${tint}0d` }}>
      <div
        className="flex items-center rounded-t-[17px] px-5 font-semibold text-black"
        style={{ height: SECTION_HEADER, background: tint, fontSize: lod === "low" ? 28 : 15 }}
      >
        {editing ? (
          <EditableText elementId={element.id} field="title" value={title} multiline={false} className="text-black" />
        ) : (
          <span className="truncate">{title || "Section"}</span>
        )}
      </div>
    </div>
  );
}
