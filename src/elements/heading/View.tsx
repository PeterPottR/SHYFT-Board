"use client";

import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import type { HeadingContent } from "./model";

export function HeadingView({ element, editing }: ElementRenderProps) {
  const { text, level } = element.content as HeadingContent;
  const size = level === 1 ? "text-[34px] font-semibold tracking-tight" : "text-[22px] font-semibold";
  return (
    <div className={`flex h-full items-center leading-tight ${size}`}>
      {editing ? (
        <EditableText elementId={element.id} field="text" value={text} placeholder="Heading" multiline={false} className={size} />
      ) : (
        <span className={text ? "truncate" : "text-fg-faint"}>{text || "Heading"}</span>
      )}
    </div>
  );
}
