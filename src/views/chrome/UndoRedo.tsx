"use client";

import { getWorkspace, useWorkspaceMeta } from "@/state/workspace";

const btn =
  "grid h-8 w-8 place-items-center rounded-[4px] text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90 disabled:pointer-events-none disabled:opacity-30";

export function UndoRedo() {
  const { canUndo, canRedo, undoLabel, redoLabel } = useWorkspaceMeta();
  return (
    <div className="flex items-center gap-1 rounded-[var(--radius)] border border-border bg-bg-elev/90 p-1 backdrop-blur">
      <button
        className={btn}
        disabled={!canUndo}
        onClick={() => getWorkspace().bus.undo()}
        title={undoLabel ? `Undo ${undoLabel} (⌘Z)` : "Undo (⌘Z)"}
        aria-label="Undo"
      >
        <Arrow />
      </button>
      <button
        className={btn}
        disabled={!canRedo}
        onClick={() => getWorkspace().bus.redo()}
        title={redoLabel ? `Redo ${redoLabel} (⇧⌘Z)` : "Redo (⇧⌘Z)"}
        aria-label="Redo"
      >
        <Arrow flip />
      </button>
    </div>
  );
}

function Arrow({ flip = false }: { flip?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path
        d="M6 4L2.5 7.5L6 11M3 7.5h6.5a4 4 0 010 8H8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
