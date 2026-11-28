"use client";

import { useEffect, useRef } from "react";
import { selection } from "@/canvas/stores";
import { elementRegistry } from "../registry";
import { getWorkspace } from "@/state/workspace";
import { elementCommands } from "@/core/commands";

const el = elementCommands(() => undefined);

interface Props {
  elementId: string;
  field: string;
  value: string;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  /** Grow the card while typing so text is never clipped (notes). */
  autoGrow?: boolean;
  /** Delete the card when editing ends with no text (notes, headings), like Milanote. */
  removeIfEmpty?: boolean;
}

/**
 * In-place text editing for any element field. Every keystroke is a command merged into one undo step
 * per editing session (`mergeKey`), so ⌘Z after typing undoes the whole edit.
 */
export function EditableText({
  elementId,
  field,
  value,
  className,
  placeholder,
  multiline = true,
  autoGrow,
  removeIfEmpty,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  // Escape, Enter and blur can all fire for one exit; run the exit once.
  const finish = () => {
    if (done.current) return;
    done.current = true;
    const empty = !ref.current?.value.trim();
    selection.edit(null);
    // Lazy import: elements must not pull canvas/actions in at module load (it imports the element registry).
    if (removeIfEmpty && empty) void import("@/canvas/actions").then((a) => a.deleteElements([elementId]));
  };

  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus();
    // Text still equal to the type's default (e.g. "Section"): select it so typing replaces it.
    const rec = getWorkspace().bus.state.elements[elementId];
    const fallback =
      rec && (elementRegistry.find(rec.type)?.handler.defaultContent() as Record<string, unknown> | undefined)?.[field];
    if (t.value && t.value === fallback) t.select();
    else t.setSelectionRange(t.value.length, t.value.length);
    return () => getWorkspace().bus.history.seal();
  }, [elementId, field]);

  return (
    <textarea
      ref={ref}
      defaultValue={value}
      placeholder={placeholder}
      rows={1}
      className={`block h-full w-full resize-none bg-transparent outline-none placeholder:text-fg-faint ${className ?? ""}`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (!multiline && e.key === "Enter") || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          finish();
        }
      }}
      onChange={(e) => {
        const mergeKey = `text:${elementId}:${field}`;
        getWorkspace().bus.dispatch(el.updateContent({ id: elementId, content: { [field]: e.target.value } }), {
          mergeKey,
          label: "Edit text",
        });
        const t = e.currentTarget;
        const rec = getWorkspace().bus.state.elements[elementId];
        if (autoGrow && rec && t.scrollHeight > t.clientHeight) {
          const h = rec.h + t.scrollHeight - t.clientHeight;
          void import("@/canvas/actions").then((a) => a.resizeCommit(elementId, { x: rec.x, y: rec.y, w: rec.w, h }, mergeKey));
        }
      }}
      onBlur={finish}
    />
  );
}
