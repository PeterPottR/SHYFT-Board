"use client";

import { useEffect } from "react";
import { getWorkspace } from "@/state/workspace";

/** True when the key event targets a text field, where the browser's own undo should win. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** ⌘Z / ⇧⌘Z (and Ctrl on other platforms). */
export function useGlobalShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Range sliders have no text undo of their own, so ⌘Z there undoes the board edit they made.
      const range = e.target instanceof HTMLInputElement && e.target.type === "range";
      if (!(e.metaKey || e.ctrlKey) || (isTypingTarget(e.target) && !range)) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        const { bus } = getWorkspace();
        if (e.shiftKey) bus.redo();
        else bus.undo();
      } else if (key === "y") {
        e.preventDefault();
        getWorkspace().bus.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
