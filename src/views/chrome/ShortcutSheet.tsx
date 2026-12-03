"use client";

import { useEffect, useRef, useState } from "react";
import { useCanvas } from "@/canvas/runtime";
import { elementRegistry } from "@/elements/registry";

type Row = [keys: string, label: string];

/** ⌘ / ⌥ / ⇧ on Apple devices, Ctrl / Alt / Shift elsewhere. */
function modifierNames() {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return mac ? { mod: "⌘", alt: "⌥", shift: "⇧" } : { mod: "Ctrl+", alt: "Alt+", shift: "Shift+" };
}

function groups(readOnly: boolean): [string, Row[]][] {
  const { mod, alt, shift } = modifierNames();
  const navigate: Row[] = [
    ["Space + drag", "Pan"],
    ["Scroll / pinch", "Zoom"],
    [`${shift}1`, "Fit all"],
    [`${shift}2`, "Fit selection"],
    [`${mod}0`, "Zoom to 100 %"],
    [`${mod}K`, "Command palette"],
    ["→ / Space", "Next slide (presenting)"],
    ["Esc", "Exit presenting"],
    ["?", "This sheet"],
  ];
  if (readOnly) return [["Navigate", navigate]];
  const create: Row[] = elementRegistry
    .list()
    .filter((t) => t.view.shortcut)
    .sort((a, b) => (a.view.toolbar?.order ?? 99) - (b.view.toolbar?.order ?? 99))
    .map((t) => [t.view.shortcut!.toUpperCase(), t.handler.type === "image" ? `${t.handler.label} (file picker)` : t.handler.label]);
  create.push(["Double-click", "Note"]);
  return [
    ["Create", create],
    ["Navigate", navigate],
    [
      "Edit",
      [
        ["Enter", "Edit text"],
        ["Esc", "Deselect"],
        ["Arrows", `Nudge (${shift} ×10)`],
        [`${mod}A`, "Select all"],
        [`${mod}D / ${alt}drag`, "Duplicate"],
        [`${mod}L`, "Lock / unlock"],
        [`${mod}] / ${mod}[`, "Bring to front / back"],
        ["⌫", "Delete"],
        [`${mod}Z / ${shift}${mod}Z`, "Undo / redo"],
      ],
    ],
    [
      "Clipboard",
      [
        [`${mod}C / ${mod}X`, "Copy / cut cards"],
        [`${mod}V`, "Paste cards, images, links or text"],
        ["Drop", "Images from files or other sites"],
      ],
    ],
  ];
}

/** Keyboard shortcut sheet: `?`, the "?" button, or the `shyft:open-shortcuts` window event. */
export function ShortcutSheet() {
  const rt = useCanvas();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => {
      setOpen(true);
      if (ref.current && !ref.current.open) ref.current.showModal();
    };
    window.addEventListener("shyft:open-shortcuts", show);
    return () => window.removeEventListener("shyft:open-shortcuts", show);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label="Keyboard shortcuts"
      onClose={() => setOpen(false)}
      // Clicking the backdrop closes; keys stay inside so they never create cards behind the sheet.
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      onKeyDown={(e) => e.stopPropagation()}
      className="m-auto max-h-[min(80dvh,640px)] w-[min(92vw,720px)] overflow-y-auto rounded-[var(--radius)] border border-border bg-bg-elev p-0 text-fg shadow-[0_24px_80px_oklch(0_0_0/0.6)] backdrop:bg-black/50"
    >
      {open && (
        <div className="p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="label-caps text-fg-muted">Keyboard shortcuts</h2>
            <button
              autoFocus
              onClick={() => ref.current?.close()}
              className="label-caps -mr-2 grid h-11 min-w-11 place-items-center px-2 text-fg-muted hover:text-fg"
            >
              Close
            </button>
          </div>
          <div className="mt-4 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {groups(rt.readOnly).map(([title, rows]) => (
              <section key={title} aria-label={title}>
                <h3 className="label-caps mb-2 text-fg-faint">{title}</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  {rows.map(([keys, label]) => (
                    <div key={keys + label} className="contents">
                      <dt>
                        <kbd className="whitespace-nowrap rounded-[3px] border border-border bg-bg px-1.5 py-0.5 font-sans text-xs text-fg">
                          {keys}
                        </kbd>
                      </dt>
                      <dd className="text-fg-muted">{label}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      )}
    </dialog>
  );
}
