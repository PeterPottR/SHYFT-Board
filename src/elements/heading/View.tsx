"use client";

import type { ElementRenderProps } from "../registry";
import { textColorCss } from "../shared/colors";
import { EditableText } from "../shared/EditableText";
import type { HeadingContent } from "./model";

export function HeadingView({ element, editing }: ElementRenderProps) {
  const { text, level, textColor } = element.content as HeadingContent;
  const size =
    level === 1
      ? "font-display text-[34px] font-bold uppercase tracking-[-0.01em]"
      : "font-display text-[22px] font-bold uppercase tracking-[0.02em]";
  return (
    <div className={`flex h-full items-center px-1 leading-tight ${size}`} style={{ color: textColorCss(textColor) }}>
      {editing ? (
        <EditableText
          elementId={element.id}
          field="text"
          value={text}
          placeholder="Heading"
          multiline={false}
          className={size}
          removeIfEmpty
        />
      ) : (
        <span className={text ? "truncate" : "text-fg-faint"}>{text || "Heading"}</span>
      )}
    </div>
  );
}
