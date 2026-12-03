"use client";

import { useEffect, type ReactNode } from "react";
import { selection } from "@/canvas/stores";
import { elementCommands } from "@/core/commands";
import { getWorkspace } from "@/state/workspace";

const cmd = elementCommands(() => undefined);

/** Field form shown while a card is in editing mode. Esc leaves; one undo step per field per session. */
export function CardForm({ children, className = "" }: { children: ReactNode; className?: string }) {
  useEffect(() => () => getWorkspace().bus.history.seal(), []);
  return (
    <div
      data-interactive
      className={`h-full overflow-hidden text-[12px] text-fg ${className}`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          selection.edit(null);
        }
      }}
    >
      {children}
    </div>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className="label-caps text-[9.5px] text-fg-faint">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  "h-6 w-full min-w-0 rounded-[4px] border border-border bg-bg px-1.5 text-[12px] tabular-nums text-fg outline-none transition-colors focus:border-accent/70";

/** Merges the patch into the card's content; typing in one field coalesces into one undo step. */
export function patchContent(id: string, field: string, content: Record<string, unknown>, label: string) {
  getWorkspace().bus.dispatch(cmd.updateContent({ id, content }), { mergeKey: `form:${id}:${field}`, label });
}

/** Parsed value of a number input, or null while it is empty / invalid (nothing is dispatched then). */
export function numberOf(raw: string, { min = 0, max = Infinity, step = 0 } = {}): number | null {
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(n)) return null;
  const v = step ? Math.round(n / step) * step : n;
  return Math.min(max, Math.max(min, v));
}
