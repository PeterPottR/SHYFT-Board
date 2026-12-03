"use client";

import { useEffect, useRef, useState } from "react";
import { useCanvas } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import { elementCommands } from "@/core/commands";
import { ShotMove, ShotSize } from "@/core/production/records";
import { importImageFile } from "@/data/assets";
import { getWorkspace } from "@/state/workspace";
import type { ImageContent } from "../image/model";
import type { ElementRenderProps } from "../registry";
import { CardForm, Field, formBtn, formGrid, inputCls, numberOf, patchContent } from "../shared/CardForm";
import { FilmCardHeader } from "../shared/FilmCardHeader";
import { useAssetUrl } from "../shared/useAssetUrl";
import { MOVE_LABEL, fmtSec, shotFrameOf, type ShotFrameContent } from "./model";
import { ASPECTS, GUIDES, fitAspect, hfov, nextAspect, ratioOf, safeArea } from "./optics";

const cmd = elementCommands(() => undefined);
/** Frame drawing space: height 100, width = aspect × 100 (the SVG letterboxes itself at any card size). */
const H = 100;

export function ShotFrameView({ element, lod, editing }: ElementRenderProps) {
  const c = shotFrameOf(element.content);
  const { readOnly } = useCanvas();
  const rootRef = useRef<HTMLDivElement>(null);
  const canEdit = !readOnly && !element.locked;

  // Dropping an image file on the frame sets its picture instead of creating an image card.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !canEdit) return;
    const image = (e: DragEvent) =>
      [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file" && i.type.startsWith("image/"));
    const over = (e: DragEvent) => {
      if (!image(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const drop = (e: DragEvent) => {
      const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      void setImageFromFile(element.id, file);
    };
    root.addEventListener("dragover", over);
    root.addEventListener("drop", drop);
    return () => {
      root.removeEventListener("dragover", over);
      root.removeEventListener("drop", drop);
    };
  }, [element.id, canEdit]);

  if (lod === "low" && !editing)
    return (
      <div className="flex h-full items-center justify-center rounded-[inherit] bg-black/60">
        <span className="font-display text-[64px] font-bold text-fg/40">{c.number}</span>
      </div>
    );

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden rounded-[inherit]">
      <FilmCardHeader
        id={element.id}
        createdAt={element.createdAt}
        kind="Shot"
        index={`#${c.number}`}
        meta={
          editing ? null : (
            <span className="truncate text-[10.5px] uppercase tracking-[0.06em]" data-shot-chips>
              <Chip>{c.size}</Chip>
              <Chip>
                {c.lensMm}mm <span className="text-fg-faint">{Math.round(hfov(c.lensMm, c.sensor))}°</span>
              </Chip>
              <Chip>{MOVE_LABEL[c.move]}</Chip>
              <Chip>{fmtSec(c.durationSec)}</Chip>
            </span>
          )
        }
        right={
          <button
            type="button"
            data-interactive
            disabled={!canEdit || editing}
            aria-label={`Aspect ${c.aspect}, click to change`}
            title={canEdit ? "Change aspect ratio" : undefined}
            onClick={() =>
              getWorkspace().bus.dispatch(cmd.updateContent({ id: element.id, content: { aspect: nextAspect(c.aspect) } }), {
                label: "Change aspect",
              })
            }
            className="shrink-0 rounded-[3px] border border-border-strong px-1 py-px text-[10.5px] tabular-nums text-fg-muted transition-colors enabled:hover:border-accent enabled:hover:text-fg"
          >
            {c.aspect}
          </button>
        }
      />
      {editing ? (
        <ShotFrameForm id={element.id} c={c} />
      ) : (
        <>
          <Frame c={c} hint={canEdit} />
          {c.description && (
            <p className="shrink-0 truncate px-3 pb-2 pt-1.5 text-[12px] leading-tight text-fg-muted">{c.description}</p>
          )}
        </>
      )}
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="mr-1.5 whitespace-nowrap after:ml-1.5 after:text-fg-faint after:content-['·'] last:after:content-none">
      {children}
    </span>
  );
}

function Frame({ c, hint }: { c: ShotFrameContent; hint: boolean }) {
  const thumb = useAssetUrl(c.thumbId ?? c.assetId);
  const W = ratioOf(c.aspect) * H;
  const frame = { x: 0, y: 0, w: W, h: H };
  const lines = { fill: "none", vectorEffect: "non-scaling-stroke" as const, strokeDasharray: "4 3" };
  return (
    <div className="relative min-h-0 flex-1 bg-black">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={`${c.aspect} frame`}
      >
        <defs>
          <linearGradient id={`sf-fill-${c.aspect}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="oklch(0.27 0.006 22)" />
            <stop offset="1" stopColor="oklch(0.19 0.005 22)" />
          </linearGradient>
        </defs>
        <rect data-frame-rect x={0} y={0} width={W} height={H} fill={`url(#sf-fill-${c.aspect})`} />
        {thumb ? (
          <image href={thumb} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
        ) : (
          <g stroke="oklch(1 0 0 / 0.06)" strokeWidth={1} {...{ vectorEffect: "non-scaling-stroke" }} data-thirds>
            {[1, 2].map((k) => (
              <g key={k}>
                <line x1={(W * k) / 3} y1={0} x2={(W * k) / 3} y2={H} />
                <line x1={0} y1={(H * k) / 3} x2={W} y2={(H * k) / 3} />
              </g>
            ))}
          </g>
        )}
        {!thumb && hint && (
          <text x={W / 2} y={H / 2 + 2} textAnchor="middle" fontSize={5.5} fill="var(--fg-faint)" className="font-sans">
            Drop a frame grab
          </text>
        )}
        {c.guides
          .filter((g) => g !== c.aspect)
          .map((g, i) => {
            const r = fitAspect(frame, ratioOf(g));
            return (
              <g key={g} data-guide={g}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} stroke="oklch(0.86 0.15 95 / 0.9)" strokeWidth={1} {...lines} />
                <text x={r.x + 2} y={r.y + 9 + i * 9} fontSize={7.5} fill="oklch(0.86 0.15 95)" className="font-mono">
                  {g}
                </text>
              </g>
            );
          })}
        {c.safe &&
          ([0.93, 0.9] as const).map((f) => {
            const r = safeArea(frame, f);
            return (
              <rect
                key={f}
                data-safe={f}
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                stroke="oklch(1 0 0 / 0.45)"
                strokeWidth={0.8}
                {...lines}
              />
            );
          })}
      </svg>
    </div>
  );
}

async function setImageFromFile(id: string, file: Blob) {
  try {
    const img = await importImageFile(getWorkspace().assets, file);
    getWorkspace().bus.dispatch(cmd.updateContent({ id, content: { assetId: img.assetId, thumbId: img.thumbId } }), {
      label: "Set frame image",
    });
  } catch (err) {
    console.error("Frame image import failed", err);
  }
}

/**
 * "Pick from board": the next image card the user clicks lends its picture to the frame.
 * Editing mode keeps only the edited card selected, so this listens for the next selection instead.
 */
function pickImageFor(frameId: string) {
  const unsub = useSelection.subscribe((s) => {
    if (s.editingId || (s.ids.length === 1 && s.ids[0] === frameId)) return;
    unsub();
    const { bus } = getWorkspace();
    const img = s.ids.length === 1 ? bus.state.elements[s.ids[0]] : undefined;
    if (img?.type !== "image" || !bus.state.elements[frameId]) return;
    const ic = img.content as ImageContent;
    bus.dispatch(cmd.updateContent({ id: frameId, content: { assetId: ic.assetId, thumbId: ic.thumbId } }), {
      label: "Use image in frame",
    });
    selection.select([frameId]);
  });
}

function ShotFrameForm({ id, c }: { id: string; c: ShotFrameContent }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const set = (field: string, value: unknown) => patchContent(id, field, { [field]: value }, "Edit shot");
  const toggleGuide = (g: (typeof GUIDES)[number]) =>
    set("guides", c.guides.includes(g) ? c.guides.filter((x) => x !== g) : [...c.guides, g]);
  return (
    <CardForm className="flex flex-col gap-2 px-3 pb-3 pt-1">
      <div className={`${formGrid} grid-cols-[52px_1fr_1fr]`}>
        <Field label="No.">
          <input
            className={inputCls}
            defaultValue={c.number}
            autoFocus
            aria-label="Shot number"
            onChange={(e) => set("number", e.target.value)}
          />
        </Field>
        <Field label="Size">
          <select className={inputCls} value={c.size} aria-label="Shot size" onChange={(e) => set("size", e.target.value)}>
            {ShotSize.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Move">
          <select className={inputCls} value={c.move} aria-label="Camera move" onChange={(e) => set("move", e.target.value)}>
            {ShotMove.options.map((m) => (
              <option key={m} value={m}>
                {MOVE_LABEL[m]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className={`${formGrid} grid-cols-[52px_1fr_1fr_1fr]`}>
        <Field label="Lens">
          <input
            className={inputCls}
            type="number"
            min={1}
            defaultValue={c.lensMm}
            aria-label="Lens mm"
            onChange={(e) => {
              const v = numberOf(e.target.value, { min: 1, max: 2000 });
              if (v !== null) set("lensMm", v);
            }}
          />
        </Field>
        <Field label="Sensor">
          <select className={inputCls} value={c.sensor} aria-label="Sensor" onChange={(e) => set("sensor", e.target.value)}>
            <option value="FF">FF</option>
            <option value="S35">S35</option>
          </select>
        </Field>
        <Field label="Dur. s">
          <input
            className={inputCls}
            type="number"
            min={0}
            step={0.5}
            defaultValue={c.durationSec}
            aria-label="Duration seconds"
            onChange={(e) => {
              const v = numberOf(e.target.value, { min: 0, max: 3600 });
              if (v !== null) set("durationSec", v);
            }}
          />
        </Field>
        <Field label="Aspect">
          <select className={inputCls} value={c.aspect} aria-label="Aspect ratio" onChange={(e) => set("aspect", e.target.value)}>
            {ASPECTS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex items-center gap-1">
        <span className="label-caps mr-0.5 text-[10.5px] text-fg-faint">Guides</span>
        {GUIDES.map((g) => (
          <Toggle key={g} on={c.guides.includes(g)} onClick={() => toggleGuide(g)} label={`${g} guide`}>
            {g}
          </Toggle>
        ))}
        <Toggle on={c.safe} onClick={() => set("safe", !c.safe)} label="Safe areas">
          Safe
        </Toggle>
      </div>
      <textarea
        className={`${inputCls} h-auto min-h-7 flex-1 resize-none py-1 leading-snug pointer-coarse:h-auto`}
        defaultValue={c.description}
        placeholder="Action, framing notes…"
        aria-label="Description"
        onChange={(e) => set("description", e.target.value)}
      />
      <div className="flex gap-1.5">
        <button type="button" className={formBtn} onClick={() => fileRef.current?.click()}>
          Upload image
        </button>
        <button
          type="button"
          className={formBtn}
          title="Then click an image card on the board"
          onClick={() => {
            setPicking(true);
            pickImageFor(id);
          }}
        >
          {picking ? "Click an image…" : "Pick from board"}
        </button>
        <button
          type="button"
          className={formBtn}
          disabled={!c.assetId}
          onClick={() => patchContent(id, "image", { assetId: null, thumbId: null }, "Remove frame image")}
        >
          Remove
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="Frame image file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void setImageFromFile(id, f);
            e.target.value = "";
          }}
        />
      </div>
    </CardForm>
  );
}

function Toggle({
  on,
  onClick,
  label,
  children,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={`h-7 rounded-[4px] border px-1.5 text-[12px] tabular-nums transition-colors pointer-coarse:h-10 ${
        on ? "border-accent bg-accent/20 text-fg" : "border-border-strong text-fg-muted hover:border-fg-faint hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
