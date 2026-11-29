"use client";

import type { ElementRenderProps } from "../registry";
import { textColorCss } from "../shared/colors";
import { EditableText } from "../shared/EditableText";
import type { NoteContent } from "./model";

export function NoteView({ element, lod, editing }: ElementRenderProps) {
  const { text, textColor } = element.content as NoteContent;
  if (lod === "low" && !editing) return <Skeleton lines={Math.min(6, Math.ceil(text.length / 40) || 1)} />;
  return (
    <div
      className="h-full overflow-hidden px-4 py-3 text-[14px] leading-[1.45] text-fg"
      style={{ color: textColorCss(textColor) }}
    >
      {editing ? (
        <EditableText elementId={element.id} field="text" value={text} placeholder="Write a note…" autoGrow removeIfEmpty />
      ) : text ? (
        <p className="whitespace-pre-wrap break-words">{text}</p>
      ) : (
        <p className="text-fg-faint">Empty note</p>
      )}
    </div>
  );
}

export function Skeleton({ lines }: { lines: number }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-3 rounded bg-fg/10" style={{ width: i === lines - 1 ? "60%" : "100%" }} />
      ))}
    </div>
  );
}
