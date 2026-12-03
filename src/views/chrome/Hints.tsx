"use client";

import { useEffect, useState } from "react";
import { useCanvas } from "@/canvas/runtime";
import { useSelection } from "@/canvas/stores";
import { useDoc } from "@/state/workspace";
import { Icon } from "./icons";

const HINTS = {
  palette: "Tip: Palette pulls this image's colours onto the board.",
  connect: "Tip: drag from the edge dots to connect cards.",
} as const;
type HintId = keyof typeof HINTS;

const key = (id: HintId) => `shyft.hint.${id}`;
const seen = (id: HintId) => {
  try {
    return localStorage.getItem(key(id)) === "1";
  } catch {
    return true; // no storage: never nag
  }
};

/** Marks a hint as learned, e.g. when the user does the thing it teaches. */
export function dismissHint(id: HintId) {
  try {
    localStorage.setItem(key(id), "1");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event("shyft:hints"));
}

/** One-time contextual tips, at most one at a time, never on view-only boards. */
export function Hints() {
  const rt = useCanvas();
  const editing = useSelection((s) => s.editingId);
  const only = useSelection((s) => (s.ids.length === 1 ? s.ids[0] : null));
  const selectedType = useDoc((s) => (only ? s.elements[only]?.type : undefined));
  const [, rerender] = useState(0);
  useEffect(() => {
    const bump = () => rerender((n) => n + 1);
    window.addEventListener("shyft:hints", bump);
    return () => window.removeEventListener("shyft:hints", bump);
  }, []);
  const id: HintId | null = selectedType === "image" ? "palette" : selectedType === "note" ? "connect" : null;
  if (rt.readOnly || editing || !id || seen(id)) return null;
  return (
    <div
      data-chrome
      role="note"
      aria-label="Tip"
      className="anim-rise-sm absolute bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-[12px] border border-border bg-bg-elev/95 py-0.5 pl-3.5 pr-0.5 text-[12px] text-fg-muted shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur max-sm:bottom-[calc(8.75rem+env(safe-area-inset-bottom))]"
    >
      <span>{HINTS[id]}</span>
      <button
        aria-label="Dismiss tip"
        title="Got it"
        onClick={() => dismissHint(id)}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[4px] text-fg-faint hover:bg-bg-elev-2 hover:text-fg"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
