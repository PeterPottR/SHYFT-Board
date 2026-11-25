"use client";

import { useWorkspaceMeta } from "@/state/workspace";

const TEXT = { idle: "", pending: "Editing…", saving: "Saving…", saved: "Saved", error: "Not saved — retrying" } as const;

/** Tiny, non-blocking autosave status. */
export function SaveIndicator() {
  const status = useWorkspaceMeta((s) => s.saveStatus);
  return (
    <span role="status" aria-live="polite" className={`text-xs ${status === "error" ? "text-danger" : "text-fg-faint"}`}>
      {TEXT[status]}
    </span>
  );
}
