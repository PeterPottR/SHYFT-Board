"use client";

import { elementCommands } from "@/core/commands";
import { useCanvas } from "@/canvas/runtime";
import { getWorkspace } from "@/state/workspace";
import { Skeleton } from "../note/View";
import type { ElementRenderProps } from "../registry";
import { textColorCss } from "../shared/colors";
import { EditableText } from "../shared/EditableText";
import type { ChecklistContent } from "./model";

const cmd = elementCommands(() => undefined);

/** Shot-list style checklist: edit as lines (one item per line), tick items directly on the canvas. */
export function ChecklistView({ element, lod, editing }: ElementRenderProps) {
  const { readOnly } = useCanvas();
  const c = element.content as ChecklistContent;
  const lines = c.text.split("\n");
  if (lod === "low" && !editing) return <Skeleton lines={Math.min(6, lines.length)} />;
  if (editing) {
    return (
      <div
        className="h-full overflow-hidden px-4 py-3 text-[14px] leading-[1.6] text-fg"
        style={{ color: textColorCss(c.textColor) }}
      >
        <EditableText
          elementId={element.id}
          field="text"
          value={c.text}
          placeholder={"One item per line\nGimbal batteries\nND filters"}
          autoGrow
          removeIfEmpty
        />
      </div>
    );
  }
  const items = lines.map((text, i) => ({ text, i, done: c.done[i] ?? false })).filter((it) => it.text.trim());
  const doneCount = items.filter((it) => it.done).length;
  const toggle = (i: number) => {
    const done = lines.map((_, j) => c.done[j] ?? false);
    done[i] = !done[i];
    getWorkspace().bus.dispatch(cmd.updateContent({ id: element.id, content: { done } }), {
      label: done[i] ? "Tick item" : "Untick item",
    });
  };
  return (
    <div className="flex h-full flex-col overflow-hidden px-4 py-3 text-[14px] leading-[1.6]">
      {items.length === 0 ? (
        <p className="text-fg-faint">Empty checklist</p>
      ) : (
        <ul className="min-h-0 flex-1">
          {items.map((it) => (
            <li key={it.i} className="flex items-start gap-2.5">
              <button
                data-interactive
                role="checkbox"
                aria-checked={it.done}
                aria-label={it.text}
                disabled={element.locked || readOnly}
                onClick={() => toggle(it.i)}
                className={`mt-[5px] grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border transition-colors duration-200 ${
                  it.done ? "border-accent bg-accent" : "border-fg-faint hover:border-fg"
                }`}
              >
                {it.done && (
                  <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" aria-hidden>
                    <path
                      d="M2.5 6.2l2.3 2.3 4.7-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
              <span
                className={`break-words transition-colors duration-200 ${it.done ? "text-fg-faint line-through" : "text-fg"}`}
                style={it.done ? undefined : { color: textColorCss(c.textColor) }}
              >
                {it.text}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <span className="label-caps mt-1 self-end tabular-nums text-fg-faint">
          {doneCount}/{items.length}
        </span>
      )}
    </div>
  );
}
