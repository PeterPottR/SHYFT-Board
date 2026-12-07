"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createElementAt } from "@/canvas/actions";
import { openImagePicker, viewCenter, zoomToFit } from "@/canvas/keyboard";
import { useCanvas, type CanvasRuntime } from "@/canvas/runtime";
import { selection } from "@/canvas/stores";
import { elementRegistry } from "@/elements/registry";
import { getWorkspace } from "@/state/workspace";
import { Icon } from "../chrome/icons";
import { isTypingTarget } from "../chrome/useGlobalShortcuts";
import { BRAINSTORM_EVENT } from "../present/Brainstorm";
import { boardElements, elementText, flyToSlide, PRESENT_EVENT } from "../present/Presenter";
import { headingClusters, readingOrder } from "../present/sectionOrder";
import { fuzzyFilter } from "./fuzzy";

export const OPEN_PALETTE_EVENT = "shyft:open-palette";
export const OPEN_SHORTCUTS_EVENT = "shyft:open-shortcuts";

interface Command {
  id: string;
  label: string;
  group: "Create" | "Film" | "Go to" | "View" | "Edit" | "Board";
  shortcut?: string;
  /** Chrome icon name (same set as the toolbar). */
  icon?: string;
  run: () => void;
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = (k: string) => (isMac() ? `⌘${k}` : `Ctrl+${k}`);
const clickChrome = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click();

/** Built when the palette opens, so new element types, sections and headings appear without wiring. */
function buildCommands(rt: CanvasRuntime): Command[] {
  const list: Command[] = [];
  const els = boardElements(rt);
  if (!rt.readOnly) {
    // Toolbar orders 10–19 are the film tools (the toolbar's "Film ▾" group); Create rows come first.
    const film = (o?: number) => o !== undefined && o >= 10 && o < 20;
    const types = elementRegistry
      .list()
      .sort((a, b) => Number(film(a.view.toolbar?.order)) - Number(film(b.view.toolbar?.order)));
    for (const { handler, view } of types) {
      list.push({
        id: `create:${handler.type}`,
        label: `Create ${handler.label.toLowerCase()}`,
        group: film(view.toolbar?.order) ? "Film" : "Create",
        shortcut: view.shortcut?.toUpperCase(),
        icon: view.toolbar?.icon,
        run: () =>
          handler.type === "image"
            ? openImagePicker(rt)
            : void createElementAt(rt, handler.type, viewCenter(rt), { avoidOverlap: true }),
      });
    }
  }
  const sections = readingOrder(els.filter((e) => e.type === "section"));
  for (const s of sections) {
    list.push({
      id: `go:${s.id}`,
      label: `Go to ${elementText(s) || "section"}`,
      group: "Go to",
      icon: "section",
      run: () => void flyToSlide(rt, { rect: s }),
    });
  }
  for (const h of headingClusters(els, elementText)) {
    list.push({
      id: `go:${h.id}`,
      label: `Go to ${h.title || "heading"}`,
      group: "Go to",
      icon: "heading",
      run: () => void flyToSlide(rt, h),
    });
  }
  const sel = selection.get().ids;
  list.push(
    { id: "present", label: "Present", group: "View", run: () => window.dispatchEvent(new Event(PRESENT_EVENT)) },
    { id: "fit", label: "Zoom to fit", group: "View", shortcut: "⇧1", icon: "fit", run: () => zoomToFit(rt) },
  );
  if (!rt.readOnly)
    list.push({
      id: "brainstorm",
      label: "Brainstorm (focus a section, sprint timer)",
      group: "View",
      shortcut: mod("."),
      run: () => window.dispatchEvent(new Event(BRAINSTORM_EVENT)),
    });
  if (sel.length)
    list.push({ id: "fit-sel", label: "Zoom to selection", group: "View", shortcut: "⇧2", run: () => zoomToFit(rt, sel) });
  list.push(
    {
      id: "zoom-100",
      label: "Zoom to 100%",
      group: "View",
      shortcut: mod("0"),
      run: () => {
        const c = viewCenter(rt);
        const { w, h } = rt.camera.viewportSize;
        void rt.camera.flyTo({ zoom: 1, x: w / 2 - c.x, y: h / 2 - c.y }, 250);
      },
    },
    {
      id: "fullscreen",
      label: "Toggle full screen",
      group: "View",
      run: () =>
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(
          () => {},
        ),
    },
    {
      id: "shortcuts",
      label: "Keyboard shortcuts",
      group: "View",
      shortcut: "?",
      run: () => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT)),
    },
  );
  if (!rt.readOnly) {
    const { bus } = getWorkspace();
    list.push(
      { id: "undo", label: "Undo", group: "Edit", shortcut: mod("Z"), run: () => bus.undo() },
      { id: "redo", label: "Redo", group: "Edit", shortcut: isMac() ? "⇧⌘Z" : "Ctrl+Y", run: () => bus.redo() },
      {
        id: "background",
        label: "Change background",
        group: "Board",
        icon: "background",
        run: () => clickChrome("Board background"),
      },
      { id: "share", label: "Share board", group: "Board", run: () => clickChrome("Share") },
    );
  }
  if (typeof document !== "undefined" && !document.fullscreenEnabled) return list.filter((c) => c.id !== "fullscreen");
  return list;
}

/**
 * ⌘K / Ctrl+K command palette: fuzzy search over creating, navigating, viewing and editing.
 * Native modal <dialog> (focus trap, Esc, top layer) with combobox + listbox semantics.
 */
export function CommandPalette() {
  const rt = useCanvas();
  const dialog = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [commands, setCommands] = useState<Command[]>([]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const results = fuzzyFilter(commands, query, (c) => c.label);
  const current = results[Math.min(active, results.length - 1)];

  useEffect(() => {
    const open = () => {
      if (document.documentElement.dataset.presenting || dialog.current?.open) return;
      setCommands(buildCommands(rt));
      setQuery("");
      setActive(0);
      dialog.current?.showModal();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k" || e.shiftKey || e.altKey) return;
      if (dialog.current?.open) {
        e.preventDefault();
        return dialog.current.close();
      }
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, open);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, open);
    };
  }, [rt]);

  useEffect(() => {
    listRef.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
  }, [active, query]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    dialog.current?.close();
    // After the dialog has returned focus, so a new card's editor can take it.
    requestAnimationFrame(() => c.run());
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = results.length;
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) setActive((a) => (n ? (Math.min(a, n - 1) + 1) % n : 0));
    else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) setActive((a) => (n ? (Math.min(a, n - 1) - 1 + n) % n : 0));
    else if (e.key === "Enter") run(current);
    else return;
    e.preventDefault();
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Command palette"
      className="palette m-0 mx-auto mt-[min(16vh,120px)] w-[min(560px,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-[8px] border border-border bg-bg-elev p-0 text-fg shadow-[0_24px_80px_-12px_rgb(0_0_0/0.8)] max-sm:mt-[calc(0.75rem+env(safe-area-inset-top))]"
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0 text-fg-faint">
          <path d="M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
        </svg>
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
          aria-label="Search commands"
          placeholder={rt.readOnly ? "Go to a section, zoom, present…" : "Create, go to, zoom, present…"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-faint"
        />
        <kbd className="label-caps shrink-0 rounded-[3px] border border-border px-1.5 py-0.5 text-fg-faint max-sm:hidden">
          Esc
        </kbd>
      </div>
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Commands"
        className="max-h-[min(408px,60dvh)] overflow-y-auto p-1.5"
      >
        {results.map((c, i) => {
          const selected = c === current;
          const header = !query && (i === 0 || results[i - 1].group !== c.group);
          return (
            <li key={c.id} role="presentation">
              {header && <p className="label-caps px-3 pb-1 pt-3 text-fg-faint first:pt-1.5">{c.group}</p>}
              <div
                id={`${listId}-${c.id}`}
                role="option"
                aria-selected={selected}
                onPointerMove={() => !selected && setActive(i)}
                onClick={() => run(c)}
                className={`relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150 ${
                  selected ? "bg-bg-elev-2 text-fg" : "text-fg-muted"
                }`}
              >
                {selected && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent" aria-hidden />}
                <span className={`grid w-4 shrink-0 place-items-center ${selected ? "text-fg" : "text-fg-faint"}`} aria-hidden>
                  {c.icon && <Icon name={c.icon} size={16} />}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                {c.shortcut && (
                  <kbd className="shrink-0 rounded-[3px] border border-border px-1.5 py-0.5 font-sans text-[11px] text-fg-faint max-sm:hidden">
                    {c.shortcut}
                  </kbd>
                )}
              </div>
            </li>
          );
        })}
        {!results.length && <li className="px-3 py-6 text-center text-sm text-fg-faint">No matching commands</li>}
      </ul>
    </dialog>
  );
}
