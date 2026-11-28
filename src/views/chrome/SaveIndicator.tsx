"use client";

import { useWorkspaceMeta } from "@/state/workspace";

const TEXT = { idle: "", pending: "Editing…", saving: "Saving…", saved: "Saved", error: "Not saved — retrying" } as const;
const DOT = {
  idle: "",
  pending: "bg-fg-faint",
  saving: "bg-accent pulse-dot",
  saved: "bg-ok",
  error: "bg-danger pulse-dot",
} as const;

/** Tiny, non-blocking autosave status: a dot plus the label (the label is the live region). */
export function SaveIndicator() {
  const status = useWorkspaceMeta((s) => s.saveStatus);
  return (
    <span className="flex items-center gap-2">
      {status !== "idle" && (
        <span aria-hidden className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${DOT[status]}`} />
      )}
      <span
        key={status}
        role="status"
        aria-live="polite"
        className={`anim-fade label-caps ${status === "error" ? "text-danger" : "text-fg-faint"}`}
      >
        {TEXT[status]}
      </span>
    </span>
  );
}
