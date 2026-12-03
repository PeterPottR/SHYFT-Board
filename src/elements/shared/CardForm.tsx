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
      className={`min-h-0 flex-1 overflow-y-auto text-[12px] text-fg ${className}`}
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

export function Field({
  label,
  title,
  children,
  className = "",
}: {
  label: string;
  /** Tooltip for a shortened label (e.g. "Costs" → "Direct costs"). */
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label title={title} className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className="label-caps whitespace-nowrap text-[10.5px] text-fg-faint">{label}</span>
      {children}
    </label>
  );
}

/** Field grid spacing shared by every film form. */
export const formGrid = "grid gap-x-2.5 gap-y-2";

/** `--border-input` (P1 token, 3:1 against the card) with a fallback so inputs read before it lands. */
export const inputBorder = "border border-[color:var(--border-input,oklch(0.52_0.01_22))]";

export const inputCls = `h-7 w-full min-w-0 rounded-[4px] ${inputBorder} bg-bg px-1.5 text-[13px] tabular-nums text-fg outline-none transition-colors focus:border-accent pointer-coarse:h-10`;

/** Secondary button inside film forms (same height as the inputs). */
export const formBtn =
  "h-7 rounded-[4px] border border-border-strong px-2 text-[12px] text-fg-muted transition-colors hover:border-fg-faint hover:text-fg disabled:opacity-40 pointer-coarse:h-10";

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
