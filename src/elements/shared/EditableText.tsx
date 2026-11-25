"use client";

import { useEffect, useRef } from "react";
import { selection } from "@/canvas/stores";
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
}

/**
 * In-place text editing for any element field. Every keystroke is a command merged into one undo step
 * per editing session (`mergeKey`), so ⌘Z after typing undoes the whole edit.
 */
export function EditableText({ elementId, field, value, className, placeholder, multiline = true }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
    return () => getWorkspace().bus.history.seal();
  }, []);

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
          selection.edit(null);
        }
      }}
      onChange={(e) =>
        getWorkspace().bus.dispatch(el.updateContent({ id: elementId, content: { [field]: e.target.value } }), {
          mergeKey: `text:${elementId}:${field}`,
          label: "Edit text",
        })
      }
      onBlur={() => selection.edit(null)}
    />
  );
}
