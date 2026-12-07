"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  arrange,
  bringToFront,
  sendToBack,
  createElementAt,
  deleteConnectors,
  deleteElements,
  duplicate,
  setColor,
  toggleLock,
  updateConnectorStyle,
  type ArrangeKind,
} from "@/canvas/actions";
import { openImagePicker, openShortcuts, viewCenter, zoomToFit } from "@/canvas/keyboard";
import { DEFAULT_LINE_WIDTH, LINE_COLORS } from "@/canvas/ConnectorLayer";
import { useCanvas, useZoom } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import type { ColorTag } from "@/core/board/records";
import { TAG_COLORS, TEXT_COLORS, supportsTextColor } from "@/elements/shared/colors";
import { paletteFromImage } from "@/elements/swatch/extract";
import { elementRegistry } from "@/elements/registry";
import { elementCommands } from "@/core/commands";
import { getWorkspace, useDoc } from "@/state/workspace";
import { dismissHint } from "./Hints";
import { Icon } from "./icons";
import { ShortcutSheet } from "./ShortcutSheet";
import { UndoRedo } from "./UndoRedo";

const panel = "rounded-[var(--radius)] border border-border bg-bg-elev/90 shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur";
const iconBtn =
  "grid h-8 w-8 place-items-center rounded-full text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90 disabled:pointer-events-none disabled:opacity-30";
/** Popovers nested in a blurred panel cannot blur themselves (nested backdrop roots), so they are opaque. */
const menuPanel = panel.replace("bg-bg-elev/90", "bg-bg-elev");
/** 44 px touch target variant for phones. */
const touchBtn = iconBtn.replace("h-8 w-8", "h-11 w-11");
/** Toolbar tile: icon over a label, shortcut badge on hover, red hairline under. */
const tileCls =
  "group relative flex w-16 flex-col items-center gap-1 rounded-full px-2 pb-1.5 pt-2 text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-95 max-sm:w-10 max-sm:px-1";
const menuItem =
  "flex h-9 w-full items-center justify-between gap-6 rounded-full px-3 text-left text-sm text-fg-muted hover:bg-bg-elev-2 hover:text-fg max-sm:h-11 disabled:pointer-events-none disabled:opacity-30";

const NARROW = "(max-width: 639px)";
/** True below 640 px (phones). */
function useNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(NARROW);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(NARROW).matches,
    () => false,
  );
}

/** Closes a popover on outside pointer-down or Escape. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [ref, open, close]);
}

/** Milanote-style element bar, bottom centre. Touch screens only: mouse / trackpad use the ⌘ + right-click ToolWheel. */
export function ElementToolbar() {
  const rt = useCanvas();
  const [filmOpen, setFilmOpen] = useState(false);
  const filmRef = useRef<HTMLDivElement>(null);
  useDismiss(filmRef, filmOpen, () => setFilmOpen(false));
  const types = elementRegistry
    .list()
    .filter((t) => t.view.toolbar)
    .sort((a, b) => a.view.toolbar!.order - b.view.toolbar!.order);
  // Toolbar orders 10–19 are film-specific types, grouped behind "Film ▾".
  const isFilm = (t: (typeof types)[number]) => t.view.toolbar!.order >= 10 && t.view.toolbar!.order < 20;
  const film = types.filter(isFilm);
  const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl ";
  const tool = (t: (typeof types)[number], wide = false) => (
    <button
      key={t.handler.type}
      title={`${t.handler.label}${t.view.shortcut ? ` (${t.view.shortcut.toUpperCase()})` : ""}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        setFilmOpen(false);
        if (t.handler.type === "image") openImagePicker(rt);
        else createElementAt(rt, t.handler.type, viewCenter(rt), { avoidOverlap: true });
      }}
      className={wide ? menuItem : tileCls}
    >
      {wide ? (
        <>
          <span className="flex items-center gap-2">
            <Icon name={t.view.toolbar!.icon} size={16} />
            {t.handler.label}
          </span>
          {t.view.shortcut && <kbd className="text-xs uppercase text-fg-faint">{t.view.shortcut}</kbd>}
        </>
      ) : (
        <>
          <span className="transition-transform duration-300 ease-cine group-hover:-translate-y-0.5">
            <Icon name={t.view.toolbar!.icon} size={20} />
          </span>
          <span className="text-[11px] tracking-wide max-sm:sr-only">{t.handler.label}</span>
          <span className="absolute right-1 top-1 text-[10px] font-semibold uppercase text-fg-faint opacity-0 transition-opacity duration-200 group-hover:opacity-100 max-sm:hidden">
            {t.view.shortcut}
          </span>
          <span className="absolute inset-x-3 bottom-0 h-px origin-center scale-x-0 bg-accent transition-transform duration-300 ease-cine group-hover:scale-x-100" />
        </>
      )}
    </button>
  );
  return (
    <div
      data-chrome
      className={`${panel} anim-rise absolute pointer-fine:hidden bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 p-1.5 toolbar-fade max-sm:max-w-[calc(100vw-1rem)] max-sm:p-1 ${filmOpen ? "z-30" : ""}`}
      style={{ ["--d" as string]: "150ms" }}
      role="toolbar"
      aria-label="Add elements"
    >
      {/* Not positioned and not masked, so the Film menu (positioned against the toolbar on phones) is not clipped by it. */}
      <div className="flex gap-1 max-sm:snap-x max-sm:gap-0.5 max-sm:overflow-x-auto max-sm:px-2 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start">
        {types.filter((t) => !isFilm(t)).map((t) => tool(t))}
        {film.length > 0 && (
          <div ref={filmRef} className="flex sm:relative">
            <button
              aria-haspopup="menu"
              aria-expanded={filmOpen}
              title="Film tools"
              onClick={() => setFilmOpen((o) => !o)}
              className={`group relative flex w-16 flex-col items-center gap-1 rounded-full px-2 pb-1.5 pt-2 text-fg-muted transition-colors duration-200 hover:bg-bg-elev-2 hover:text-fg max-sm:w-10 max-sm:px-1 ${filmOpen ? "bg-bg-elev-2 text-fg" : ""}`}
            >
              <Icon name="film" size={20} />
              <span className="text-[11px] tracking-wide max-sm:sr-only">Film ▾</span>
            </button>
            {filmOpen && (
              <div
                role="menu"
                aria-label="Film tools"
                className={`${menuPanel} anim-rise-sm absolute bottom-full right-0 z-50 mb-3 min-w-52 p-1 max-sm:left-0 max-sm:mb-2`}
              >
                {film.map((t) => tool(t, true))}
              </div>
            )}
          </div>
        )}
        <span className="mx-0.5 w-px self-stretch bg-border max-sm:hidden" />
        <button
          title={`Search and commands (${mod.trim()}K)`}
          aria-label="Command palette"
          onClick={() => window.dispatchEvent(new Event("shyft:open-palette"))}
          className={tileCls}
        >
          <span className="transition-transform duration-300 ease-cine group-hover:-translate-y-0.5">
            <svg
              width={20}
              height={20}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 100-13M15.5 15.5L20 20" />
            </svg>
          </span>
          <span className="text-[11px] tracking-wide">Search</span>
          <span className="absolute right-1 top-1 text-[10px] font-semibold uppercase text-fg-faint opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            {mod.trim()}K
          </span>
          <span className="absolute inset-x-3 bottom-0 h-px origin-center scale-x-0 bg-accent transition-transform duration-300 ease-cine group-hover:scale-x-100" />
        </button>
      </div>
    </div>
  );
}

/** Zoom controls + undo/redo, bottom left. */
export function ZoomControls({ undo = true }: { undo?: boolean }) {
  const rt = useCanvas();
  const zoom = useZoom();
  const hasSelection = useSelection((s) => s.ids.length > 0);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuRef, menu, () => setMenu(false));
  const zoomTo = (target: number) => {
    const { w, h } = rt.camera.viewportSize;
    const c = rt.camera.value;
    target = Math.min(4, Math.max(0.05, target));
    const k = target / c.zoom;
    void rt.camera.flyTo({ zoom: target, x: w / 2 - (w / 2 - c.x) * k, y: h / 2 - (h / 2 - c.y) * k }, 220);
  };
  const zoomBy = (f: number) => zoomTo(rt.camera.value.zoom * f);
  const pick = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  return (
    <div
      data-chrome
      className="anim-rise absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-2 max-sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
      style={{ ["--d" as string]: "220ms" }}
    >
      {undo && <UndoRedo />}
      <div className={`${panel} flex items-center gap-0.5 p-1`}>
        <button
          className={`${iconBtn} max-sm:h-11 max-sm:w-11`}
          onClick={() => zoomBy(1 / 1.25)}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Icon name="minus" size={16} />
        </button>
        <div ref={menuRef} className="relative">
          <button
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label="Zoom level"
            title="Zoom level"
            onClick={() => setMenu((o) => !o)}
            className={`h-8 w-12 rounded-full text-center text-xs font-medium tabular-nums text-fg-muted transition-colors hover:bg-bg-elev-2 hover:text-fg max-sm:h-11 ${menu ? "bg-bg-elev-2 text-fg" : ""}`}
          >
            {Math.round(zoom * 100)}%
          </button>
          {menu && (
            <div role="menu" aria-label="Zoom" className={`${menuPanel} anim-rise-sm absolute bottom-full left-0 mb-2 w-52 p-1`}>
              {[0.5, 1, 2].map((z) => (
                <button key={z} role="menuitem" className={menuItem} onClick={pick(() => zoomTo(z))}>
                  {z * 100} %{z === 1 && <kbd className="text-xs text-fg-faint">{modifierKey()}0</kbd>}
                </button>
              ))}
              <span className="my-1 block h-px bg-border" />
              <button role="menuitem" className={menuItem} onClick={pick(() => zoomToFit(rt))}>
                Fit all <kbd className="text-xs text-fg-faint">⇧1</kbd>
              </button>
              <button
                role="menuitem"
                className={menuItem}
                disabled={!hasSelection}
                onClick={pick(() => zoomToFit(rt, selection.get().ids))}
              >
                Fit selection <kbd className="text-xs text-fg-faint">⇧2</kbd>
              </button>
            </div>
          )}
        </div>
        <button
          className={`${iconBtn} max-sm:h-11 max-sm:w-11`}
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Icon name="plus" size={16} />
        </button>
        <button
          className={`${iconBtn} max-sm:h-11 max-sm:w-11`}
          onClick={() => zoomToFit(rt)}
          aria-label="Zoom to fit"
          title="Zoom to fit (⇧1)"
        >
          <Icon name="fit" size={16} />
        </button>
        <button
          className={`${iconBtn} text-sm font-medium max-sm:h-11 max-sm:w-11`}
          onClick={openShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          ?
        </button>
      </div>
      {zoom < 0.35 && <span className="label-caps pointer-events-none text-fg-faint max-sm:hidden">Zoom in to read</span>}
      <ShortcutSheet />
    </div>
  );
}

const modifierKey = () => (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+");

const COLORS: ColorTag[] = ["none", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray"];
const ARRANGE: { kind: ArrangeKind; icon: string; label: string }[] = [
  { kind: "left", icon: "alignLeft", label: "Align left" },
  { kind: "hcenter", icon: "alignCenter", label: "Align centre" },
  { kind: "right", icon: "alignRight", label: "Align right" },
  { kind: "top", icon: "alignTop", label: "Align top" },
  { kind: "vcenter", icon: "alignMiddle", label: "Align middle" },
  { kind: "bottom", icon: "alignBottom", label: "Align bottom" },
  { kind: "distribute-x", icon: "distX", label: "Distribute horizontally" },
  { kind: "distribute-y", icon: "distY", label: "Distribute vertically" },
  { kind: "tidy", icon: "tidy", label: "Tidy into grid" },
];

/** Contextual actions for the current selection, top centre. */
export function SelectionToolbar() {
  const rt = useCanvas();
  const ids = useSelection((s) => s.ids);
  const connectorIds = useSelection((s) => s.connectorIds);
  const editing = useSelection((s) => s.editingId);
  const locked = useDoc((s) => ids.length > 0 && ids.every((id) => s.elements[id]?.locked));
  const narrow = useNarrow();

  if (connectorIds.size) {
    const cids = [...connectorIds];
    return (
      <div
        data-chrome
        className={`${panel} anim-drop-sm absolute left-1/2 top-4 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto p-1 [scrollbar-width:none] [&>*]:shrink-0`}
        role="toolbar"
        aria-label="Connector"
      >
        <button
          className={iconBtn}
          title="Solid"
          aria-label="Solid line"
          onClick={() => updateConnectorStyle(cids, { style: "solid" })}
        >
          <Icon name="solid" />
        </button>
        <button
          className={iconBtn}
          title="Dashed"
          aria-label="Dashed line"
          onClick={() => updateConnectorStyle(cids, { style: "dashed" })}
        >
          <Icon name="dashed" />
        </button>
        <button className={`${iconBtn} w-auto px-2 text-xs`} onClick={() => updateConnectorStyle(cids, { curved: true })}>
          Curved
        </button>
        <button className={`${iconBtn} w-auto px-2 text-xs`} onClick={() => updateConnectorStyle(cids, { curved: false })}>
          Straight
        </button>
        <Divider />
        <LineStyle ids={cids} />
        <Divider />
        <button className={iconBtn} title="Delete" aria-label="Delete connector" onClick={() => deleteConnectors(cids)}>
          <Icon name="trash" />
        </button>
      </div>
    );
  }
  if (!ids.length || editing) return null;
  if (narrow) return <NarrowSelectionToolbar ids={ids} locked={locked} />;

  return (
    <div
      data-chrome
      className={`${panel} anim-drop-sm absolute left-1/2 top-4 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto p-1 [scrollbar-width:none] [&>*]:shrink-0`}
      role="toolbar"
      aria-label="Selection"
    >
      <HeadingLevel ids={ids} />
      <span className="whitespace-nowrap px-2 text-xs text-fg-faint">
        <span key={ids.length} className="anim-fade inline-block font-medium tabular-nums text-fg">
          {ids.length}
        </span>{" "}
        selected
      </span>
      <Divider />
      <ColourSwatches ids={ids} />
      <ExtractPalette ids={ids} />
      {ids.length > 1 && (
        <>
          <Divider />
          {ARRANGE.map((a) => (
            <button key={a.kind} className={iconBtn} title={a.label} aria-label={a.label} onClick={() => arrange(ids, a.kind)}>
              <Icon name={a.icon} size={16} />
            </button>
          ))}
        </>
      )}
      <Divider />
      <button className={iconBtn} title="Bring to front (⌘])" aria-label="Bring to front" onClick={() => bringToFront(rt, ids)}>
        <Icon name="front" size={16} />
      </button>
      <button className={iconBtn} title="Send to back (⌘[)" aria-label="Send to back" onClick={() => sendToBack(rt, ids)}>
        <Icon name="back" size={16} />
      </button>
      <button className={iconBtn} title="Duplicate (⌘D, or ⌥-drag)" aria-label="Duplicate" onClick={() => duplicate(rt, ids)}>
        <Icon name="copy" size={16} />
      </button>
      <button
        className={iconBtn}
        title={locked ? "Unlock (⌘L)" : "Lock (⌘L)"}
        aria-label={locked ? "Unlock" : "Lock"}
        onClick={() => toggleLock(ids)}
      >
        <Icon name={locked ? "unlock" : "lock"} size={16} />
      </button>
      <button className={iconBtn} title="Delete (⌫)" aria-label="Delete" onClick={() => deleteElements(ids)}>
        <Icon name="trash" size={16} />
      </button>
      <button
        className={`${iconBtn} w-auto whitespace-nowrap px-2 text-xs`}
        onClick={() => zoomToFit(rt, ids)}
        title="Zoom to selection (⇧2)"
      >
        Zoom to selection
      </button>
    </div>
  );
}

/**
 * Phone selection bar: one row of 44 px targets (Colour, Palette, Duplicate, Delete, More) that never scrolls;
 * colours and the arrange / lock actions open as a sheet below it.
 */
function NarrowSelectionToolbar({ ids, locked }: { ids: readonly string[]; locked: boolean }) {
  const rt = useCanvas();
  const [sheet, setSheet] = useState<"colour" | "more" | null>(null);
  const toggle = (s: "colour" | "more") => setSheet((o) => (o === s ? null : s));
  const color = useDoc((s) => s.elements[ids[0]]?.color ?? "none");
  return (
    <div
      data-chrome
      className="anim-drop-sm absolute left-1/2 top-3 flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col items-center gap-2"
      role="toolbar"
      aria-label="Selection"
    >
      <div className={`${panel} flex max-w-full items-center gap-0.5 p-1`}>
        <button
          className={touchBtn}
          aria-label="Colour"
          aria-expanded={sheet === "colour"}
          title="Colour"
          onClick={() => toggle("colour")}
        >
          <span
            className="h-4 w-4 rounded-full border border-white/30"
            style={{ background: color === "none" ? "transparent" : TAG_COLORS[color] }}
          />
        </button>
        <ExtractPalette ids={ids} narrow />
        <button className={touchBtn} aria-label="Duplicate" title="Duplicate" onClick={() => duplicate(rt, ids)}>
          <Icon name="copy" size={18} />
        </button>
        <button className={touchBtn} aria-label="Delete" title="Delete" onClick={() => deleteElements(ids)}>
          <Icon name="trash" size={18} />
        </button>
        <button
          className={`${touchBtn} ${sheet === "more" ? "bg-bg-elev-2 text-fg" : ""}`}
          aria-label="More actions"
          aria-expanded={sheet === "more"}
          title="More"
          onClick={() => toggle("more")}
        >
          <Icon name="more" size={20} />
        </button>
      </div>
      {sheet && (
        <div
          className={`${panel} anim-drop-sm flex max-w-full flex-wrap items-center justify-center gap-0.5 p-1 ${sheet === "colour" ? "w-[15rem]" : ""}`}
        >
          {sheet === "colour" ? (
            <ColourSwatches ids={ids} narrow />
          ) : (
            <>
              <HeadingLevel ids={ids} narrow />
              {ids.length > 1 &&
                ARRANGE.map((a) => (
                  <button
                    key={a.kind}
                    className={touchBtn}
                    title={a.label}
                    aria-label={a.label}
                    onClick={() => arrange(ids, a.kind)}
                  >
                    <Icon name={a.icon} size={18} />
                  </button>
                ))}
              <button className={touchBtn} aria-label="Bring to front" onClick={() => bringToFront(rt, ids)}>
                <Icon name="front" size={18} />
              </button>
              <button className={touchBtn} aria-label="Send to back" onClick={() => sendToBack(rt, ids)}>
                <Icon name="back" size={18} />
              </button>
              <button className={touchBtn} aria-label={locked ? "Unlock" : "Lock"} onClick={() => toggleLock(ids)}>
                <Icon name={locked ? "unlock" : "lock"} size={18} />
              </button>
              <button className={`${touchBtn} w-auto px-3 text-xs`} onClick={() => zoomToFit(rt, ids)}>
                Zoom to selection
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-border" />;
}

/** Empty board: one quiet line that teaches the first move. Gone as soon as anything is on the board. */
export function EmptyBoardHint({ boardId }: { boardId: string }) {
  const empty = useDoc((s) => !Object.values(s.elements).some((e) => e.boardId === boardId));
  if (!empty) return null;
  return (
    <div
      className="anim-rise pointer-events-none absolute inset-0 grid place-items-center"
      style={{ ["--d" as string]: "300ms" }}
    >
      <p className="text-center">
        <span className="block font-serif text-[28px] italic text-fg-muted">Start with a note.</span>
        <span className="label-caps mt-3 block text-fg-faint pointer-coarse:hidden">
          {modifierKey().replace("+", "")} + right-click for tools · N for a note · drop images and links
        </span>
        <span className="label-caps mt-3 hidden text-fg-faint pointer-coarse:block">Tap a tool below to add a card</span>
      </p>
    </div>
  );
}

const contentCommands = elementCommands(() => undefined);

/** H1 / H2 switch, shown when exactly one heading is selected. */
function HeadingLevel({ ids, narrow = false }: { ids: readonly string[]; narrow?: boolean }) {
  const heading = useDoc((s) => (ids.length === 1 && s.elements[ids[0]]?.type === "heading" ? s.elements[ids[0]] : null));
  if (!heading) return null;
  const level = (heading.content as { level: 1 | 2 }).level;
  return (
    <>
      {([1, 2] as const).map((l) => (
        <button
          key={l}
          aria-pressed={level === l}
          aria-label={`Heading level ${l}`}
          onClick={() => getWorkspace().bus.dispatch(contentCommands.updateContent({ id: heading.id, content: { level: l } }))}
          className={`${narrow ? touchBtn : iconBtn} label-caps ${level === l ? "bg-bg-elev-2 text-fg" : ""}`}
        >
          H{l}
        </button>
      ))}
      {!narrow && <Divider />}
    </>
  );
}

/**
 * Colour row: applies the card's tag colour, or (with "A" pressed) the text colour of every selected
 * note / heading / checklist as one undoable step. Types without text colour are skipped.
 */
function ColourSwatches({ ids, narrow = false }: { ids: readonly string[]; narrow?: boolean }) {
  const [textMode, setTextMode] = useState(false);
  const textIds = useDoc(useShallow((s) => ids.filter((id) => s.elements[id] && supportsTextColor(s.elements[id].type))));
  const text = textMode && textIds.length > 0;
  const apply = (c: ColorTag) => {
    if (!text) return setColor(ids, c);
    getWorkspace().bus.dispatch(
      textIds.map((id) => contentCommands.updateContent({ id, content: { textColor: c } })),
      { label: "Set text colour" },
    );
  };
  return (
    <>
      {textIds.length > 0 && (
        <button
          aria-label="Text colour"
          aria-pressed={text}
          title={text ? "Colouring text (click for card colour)" : "Colour text instead of the card"}
          onClick={() => setTextMode(!text)}
          className={`${narrow ? touchBtn : iconBtn} font-display text-[15px] font-bold ${text ? "bg-bg-elev-2 text-fg underline decoration-accent decoration-2 underline-offset-4" : ""}`}
        >
          A
        </button>
      )}
      {COLORS.map((c) => (
        <button
          key={c}
          title={c === "none" ? (text ? "Default text" : "No colour") : c}
          onClick={() => apply(c)}
          className={`group grid place-items-center ${narrow ? "h-11 w-11" : "h-7 w-6"}`}
          aria-label={`${text ? "Text colour" : "Colour"} ${c}`}
        >
          {text ? (
            <span
              className="text-[13px] font-bold leading-none transition-transform duration-200 ease-cine group-hover:scale-125"
              style={{ color: c === "none" ? "var(--fg)" : TEXT_COLORS[c] }}
            >
              A
            </span>
          ) : (
            <span
              className="h-3.5 w-3.5 rounded-full border border-white/20 transition-transform duration-200 ease-cine group-hover:scale-125"
              style={{ background: c === "none" ? "transparent" : TAG_COLORS[c] }}
            />
          )}
        </button>
      ))}
    </>
  );
}

/** "Extract palette": shown when exactly one image is selected; adds its 5 dominant colours as swatches below it. */
function ExtractPalette({ ids, narrow = false }: { ids: readonly string[]; narrow?: boolean }) {
  const image = useDoc((s) => ids.length === 1 && s.elements[ids[0]]?.type === "image");
  const [busy, setBusy] = useState(false);
  if (!image) return null;
  return (
    <>
      {!narrow && <Divider />}
      <button
        className={`${narrow ? touchBtn : iconBtn} w-auto px-2 text-xs`}
        title="Extract palette: add this image's 5 main colours as swatches"
        aria-label="Extract palette"
        disabled={busy}
        onClick={() => {
          dismissHint("palette");
          setBusy(true);
          paletteFromImage(ids[0])
            .then((created) => created.length && selection.select(created))
            .catch((err) => console.error("Palette extraction failed", err))
            .finally(() => setBusy(false));
        }}
      >
        <span className="flex items-center gap-1.5">
          <Icon name="palette" size={16} />
          Palette
        </span>
      </button>
    </>
  );
}

const LINE_TAGS = ["none", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray"] as const;
const LINE_WIDTHS = [
  { w: 1.25, label: "Thin" },
  { w: 2, label: "Medium" },
  { w: 3.5, label: "Thick" },
];

/** Colour and thickness for the selected connectors (default: white, medium). */
function LineStyle({ ids }: { ids: readonly string[] }) {
  const first = useDoc((s) => s.connectors[ids[0]]);
  const color = first?.color ?? "none";
  const width = first?.width ?? DEFAULT_LINE_WIDTH;
  return (
    <>
      {LINE_TAGS.map((t) => (
        <button
          key={t}
          title={t === "none" ? "White" : t}
          aria-label={`Line colour ${t === "none" ? "white" : t}`}
          aria-pressed={color === t}
          onClick={() => updateConnectorStyle(ids, { color: t })}
          className="group grid h-7 w-6 place-items-center"
        >
          <span
            className={`h-3.5 w-3.5 rounded-full transition-transform duration-200 ease-cine group-hover:scale-125 ${color === t ? "ring-2 ring-fg ring-offset-2 ring-offset-bg-elev" : ""}`}
            style={{ background: LINE_COLORS[t] }}
          />
        </button>
      ))}
      <Divider />
      {LINE_WIDTHS.map(({ w, label }) => (
        <button
          key={w}
          title={label}
          aria-label={`${label} line`}
          aria-pressed={Math.abs(width - w) < 0.01}
          onClick={() => updateConnectorStyle(ids, { width: w })}
          className={`${iconBtn} ${Math.abs(width - w) < 0.01 ? "bg-bg-elev-2 text-fg" : ""}`}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
            <path d="M3 9h12" stroke="currentColor" strokeWidth={w * 1.2} strokeLinecap="round" />
          </svg>
        </button>
      ))}
    </>
  );
}
