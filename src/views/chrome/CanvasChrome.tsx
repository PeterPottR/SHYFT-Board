"use client";

import { useState } from "react";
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
import { openImagePicker, viewCenter, zoomToFit } from "@/canvas/keyboard";
import { DEFAULT_LINE_WIDTH, LINE_COLORS } from "@/canvas/ConnectorLayer";
import { useCanvas, useZoom } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import type { ColorTag } from "@/core/board/records";
import { TAG_COLORS, TEXT_COLORS, supportsTextColor } from "@/elements/shared/colors";
import { paletteFromImage } from "@/elements/swatch/extract";
import { elementRegistry } from "@/elements/registry";
import { elementCommands } from "@/core/commands";
import { getWorkspace, useDoc } from "@/state/workspace";
import { Icon } from "./icons";
import { UndoRedo } from "./UndoRedo";

const panel = "rounded-[var(--radius)] border border-border bg-bg-elev/90 shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur";
const iconBtn =
  "grid h-8 w-8 place-items-center rounded-[4px] text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90 disabled:pointer-events-none disabled:opacity-30";

/** Milanote-style element bar, bottom centre. */
export function ElementToolbar() {
  const rt = useCanvas();
  const types = elementRegistry
    .list()
    .filter((t) => t.view.toolbar)
    .sort((a, b) => a.view.toolbar!.order - b.view.toolbar!.order);
  return (
    <div
      className={`${panel} anim-rise absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 gap-1 p-1.5`}
      style={{ ["--d" as string]: "150ms" }}
      role="toolbar"
      aria-label="Add elements"
    >
      {types.map(({ handler, view }) => (
        <button
          key={handler.type}
          title={`${handler.label} (${view.shortcut?.toUpperCase()})`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            handler.type === "image"
              ? openImagePicker(rt)
              : createElementAt(rt, handler.type, viewCenter(rt), { avoidOverlap: true })
          }
          className="group relative flex w-16 flex-col items-center max-sm:w-11 gap-1 rounded-[4px] px-2 pb-1.5 pt-2 text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-95"
        >
          <span className="transition-transform duration-300 ease-cine group-hover:-translate-y-0.5">
            <Icon name={view.toolbar!.icon} size={20} />
          </span>
          <span className="text-[11px] tracking-wide max-sm:sr-only">{handler.label}</span>
          <span className="absolute right-1 top-1 text-[10px] font-semibold uppercase text-fg-faint max-sm:hidden opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            {view.shortcut}
          </span>
          <span className="absolute inset-x-3 bottom-0 h-px origin-center scale-x-0 bg-accent transition-transform duration-300 ease-cine group-hover:scale-x-100" />
        </button>
      ))}
    </div>
  );
}

/** Zoom controls + undo/redo, bottom left. */
export function ZoomControls({ undo = true }: { undo?: boolean }) {
  const rt = useCanvas();
  const zoom = useZoom();
  const zoomBy = (f: number) => {
    const { w, h } = rt.camera.viewportSize;
    const c = rt.camera.value;
    const target = Math.min(4, Math.max(0.05, c.zoom * f));
    const k = target / c.zoom;
    void rt.camera.flyTo({ zoom: target, x: w / 2 - (w / 2 - c.x) * k, y: h / 2 - (h / 2 - c.y) * k }, 220);
  };
  return (
    <div
      className="anim-rise absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-2 max-sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
      style={{ ["--d" as string]: "220ms" }}
    >
      {undo && <UndoRedo />}
      <div className={`${panel} flex items-center gap-0.5 p-1`}>
        <button className={iconBtn} onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
          <Icon name="minus" size={16} />
        </button>
        <span className="w-12 text-center text-xs font-medium tabular-nums text-fg-muted">{Math.round(zoom * 100)}%</span>
        <button className={iconBtn} onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
          <Icon name="plus" size={16} />
        </button>
        <button className={iconBtn} onClick={() => zoomToFit(rt)} aria-label="Zoom to fit" title="Zoom to fit (⇧1)">
          <Icon name="fit" size={16} />
        </button>
      </div>
    </div>
  );
}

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

  if (connectorIds.size) {
    const cids = [...connectorIds];
    return (
      <div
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

  return (
    <div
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
        Zoom to
      </button>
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
        <span className="label-caps mt-3 block text-fg-faint pointer-coarse:hidden">Press N, double-click, or drop images</span>
        <span className="label-caps mt-3 hidden text-fg-faint pointer-coarse:block">Tap a tool below to add a card</span>
      </p>
    </div>
  );
}

const contentCommands = elementCommands(() => undefined);

/** H1 / H2 switch, shown when exactly one heading is selected. */
function HeadingLevel({ ids }: { ids: readonly string[] }) {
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
          className={`${iconBtn} label-caps ${level === l ? "bg-bg-elev-2 text-fg" : ""}`}
        >
          H{l}
        </button>
      ))}
      <Divider />
    </>
  );
}

/**
 * Colour row: applies the card's tag colour, or (with "A" pressed) the text colour of every selected
 * note / heading / checklist as one undoable step. Types without text colour are skipped.
 */
function ColourSwatches({ ids }: { ids: readonly string[] }) {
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
          className={`${iconBtn} font-display text-[15px] font-bold ${text ? "bg-bg-elev-2 text-fg underline decoration-accent decoration-2 underline-offset-4" : ""}`}
        >
          A
        </button>
      )}
      {COLORS.map((c) => (
        <button
          key={c}
          title={c === "none" ? (text ? "Default text" : "No colour") : c}
          onClick={() => apply(c)}
          className="group grid h-7 w-6 place-items-center"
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
function ExtractPalette({ ids }: { ids: readonly string[] }) {
  const image = useDoc((s) => ids.length === 1 && s.elements[ids[0]]?.type === "image");
  const [busy, setBusy] = useState(false);
  if (!image) return null;
  return (
    <>
      <Divider />
      <button
        className={iconBtn}
        title="Extract palette"
        aria-label="Extract palette"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          paletteFromImage(ids[0])
            .then((created) => created.length && selection.select(created))
            .catch((err) => console.error("Palette extraction failed", err))
            .finally(() => setBusy(false));
        }}
      >
        <Icon name="palette" size={16} />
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
