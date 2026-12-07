"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useCanvas, useZoom, type CanvasRuntime } from "@/canvas/runtime";
import { useSelection } from "@/canvas/stores";
import type { ElementRecord } from "@/core/board/records";
import { TAG_COLORS } from "@/elements/shared/colors";
import { useAssetUrl } from "@/elements/shared/useAssetUrl";
import { getWorkspace, useDoc } from "@/state/workspace";
import { buildSlides, type Slide } from "../present/sectionOrder";
import { elementText, flyToSlide } from "../present/Presenter";
import { lensMm, nearestSlide, pad2, stripNumber } from "./filmHudMath";
import { Icon } from "./icons";

/** Sections (else heading clusters) of this board in reading order — the same "scenes" the presenter uses. */
function useScenes(rt: CanvasRuntime): Slide[] {
  const elements = useDoc((s) => s.elements);
  return useMemo(
    () =>
      buildSlides(
        Object.values(elements).filter((e) => e.boardId === rt.boardId),
        elementText,
      ),
    [elements, rt.boardId],
  );
}

/** Index of the scene nearest the viewport centre; re-renders only when it changes. */
function useCurrentScene(rt: CanvasRuntime, scenes: Slide[]): number {
  const get = () => {
    const { w, h } = rt.camera.viewportSize;
    return nearestSlide(
      scenes.map((s) => s.rect),
      rt.camera.screenToWorld({ x: w / 2, y: h / 2 }),
    );
  };
  return useSyncExternalStore(
    (l) => rt.camera.subscribe(l),
    get,
    () => -1,
  );
}

/** "Takes": undoable actions since the board opened (typing bursts of one action count once, like History merging). */
function useTakes(): number {
  const [takes, setTakes] = useState(0);
  useEffect(() => {
    let last = { label: "", at: 0 };
    return getWorkspace().bus.subscribe((e) => {
      if (e.kind !== "dispatch") return;
      const at = Date.parse(e.at) || Date.now();
      if (e.label !== last.label || at - last.at > 1200) setTakes((n) => n + 1);
      last = { label: e.label, at };
    });
  }, []);
  return takes;
}

/** Slate + film strip: the board read as scenes. Chrome only; hidden while presenting (data-chrome). */
export function FilmHud() {
  const rt = useCanvas();
  const scenes = useScenes(rt);
  const current = useCurrentScene(rt, scenes);
  if (!scenes.length) return null;
  return (
    <>
      <Slate rt={rt} scenes={scenes} current={current} />
      {scenes.length > 1 && <FilmStrip rt={rt} scenes={scenes} current={current} />}
    </>
  );
}

const cell = "flex items-baseline gap-1.5 px-2.5 py-1.5";

/** Clapper-slate plate, top left: scene nearest the centre, take count, zoom as a lens. */
function Slate({ rt, scenes, current }: { rt: CanvasRuntime; scenes: Slide[]; current: number }) {
  const zoom = useZoom();
  const takes = useTakes();
  // Below 1280 px the centred selection toolbar can reach the slate's corner.
  const selecting = useSelection((s) => s.ids.length > 0 || s.connectorIds.size > 0);
  const i = Math.max(0, current);
  const scene = scenes[i];
  return (
    <div
      data-chrome
      data-testid="slate"
      className={`anim-drop-sm absolute left-[max(1rem,env(safe-area-inset-left))] top-4 overflow-hidden rounded-[6px] border border-border bg-bg-elev/90 shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur max-lg:hidden ${selecting ? "max-xl:hidden" : ""}`}
    >
      <div className="clapper h-1.5" aria-hidden />
      <div className="flex items-stretch divide-x divide-border">
        <button
          title={scenes.length > 1 ? "Next scene" : scene.title}
          aria-label={`Scene ${pad2(i + 1)}, ${scene.title}. Go to next scene`}
          onClick={() => void flyToSlide(rt, scenes[(i + 1) % scenes.length])}
          className={`${cell} group min-w-0 transition-colors hover:bg-bg-elev-2`}
        >
          <span className="label-caps text-fg-faint">Sc</span>
          <span key={scene.id} className="slate-snap inline-flex items-baseline gap-1.5">
            <span data-testid="slate-scene" className="font-display text-[13px] font-bold tabular-nums text-fg">
              {pad2(i + 1)}
            </span>
            <span className="label-caps max-w-[22ch] truncate text-fg-muted group-hover:text-fg">{stripNumber(scene.title)}</span>
          </span>
        </button>
        {!rt.readOnly && (
          <span className={cell} title="Takes: actions since you opened the board">
            <span className="label-caps text-fg-faint">Tk</span>
            <span data-testid="slate-take" className="font-display text-[13px] font-bold tabular-nums text-fg">
              {takes}
            </span>
          </span>
        )}
        <span className={cell} title={`Zoom ${Math.round(zoom * 100)} % (100 % = 50 mm)`}>
          <span data-testid="slate-lens" className="font-display text-[13px] font-bold tabular-nums text-fg">
            {lensMm(zoom)}
          </span>
          <span className="label-caps text-fg-faint">mm</span>
        </span>
      </div>
    </div>
  );
}

/** One frame per scene above the zoom HUD; click to fly there, drag along the strip to scrub. */
function FilmStrip({ rt, scenes, current }: { rt: CanvasRuntime; scenes: Slide[]; current: number }) {
  const [open, setOpen] = useState(true);
  const elements = useDoc((s) => s.elements);
  return (
    <div
      data-chrome
      className="anim-rise absolute bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex items-end gap-1.5 max-sm:hidden"
      style={{ ["--d" as string]: "260ms" }}
    >
      <button
        aria-expanded={open}
        aria-label={open ? "Hide film strip" : "Show film strip"}
        title={open ? "Hide film strip" : "Film strip"}
        onClick={() => setOpen((o) => !o)}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-bg-elev/90 text-fg-muted shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur transition-colors hover:bg-bg-elev-2 hover:text-fg"
      >
        <Icon name="film" size={16} />
      </button>
      {open && (
        <nav
          aria-label="Scenes"
          className="anim-fade max-w-[min(56vw,40rem)] overflow-hidden rounded-xl border border-border bg-[oklch(0.1_0.004_22)] shadow-[0_12px_40px_oklch(0_0_0/0.55)]"
        >
          <div className="sprocket" aria-hidden />
          <div className="flex gap-1.5 overflow-x-auto px-1.5 py-1 [scrollbar-width:none]">
            {scenes.map((s, i) => (
              <Frame
                key={s.id}
                n={i + 1}
                scene={s}
                el={elements[s.id]}
                thumbId={firstImage(elements, s)}
                current={i === current}
                onGo={(ms) => void flyToSlide(rt, s, ms)}
              />
            ))}
          </div>
          <div className="sprocket" aria-hidden />
        </nav>
      )}
    </div>
  );
}

/** Thumbnail of the top-left image inside a scene (child of the section, or centred in its rect). */
function firstImage(elements: Record<string, ElementRecord>, s: Slide): string | null {
  const { x, y, w, h } = s.rect;
  const img = Object.values(elements)
    .filter((e) => {
      if (e.type !== "image") return false;
      if (e.parentId === s.id) return true;
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      return !e.parentId && cx >= x && cx <= x + w && cy >= y && cy <= y + h;
    })
    .sort((a, b) => a.y - b.y || a.x - b.x)[0];
  const c = img?.content as { thumbId?: string | null; assetId?: string } | undefined;
  return c ? (c.thumbId ?? c.assetId ?? null) : null;
}

function Frame({
  n,
  scene,
  el,
  thumbId,
  current,
  onGo,
}: {
  n: number;
  scene: Slide;
  el: ElementRecord | undefined;
  thumbId: string | null;
  current: boolean;
  onGo: (ms?: number) => void;
}) {
  const src = useAssetUrl(thumbId);
  const tag = el?.color && el.color !== "none" ? TAG_COLORS[el.color] : null;
  return (
    <button
      data-testid="film-frame"
      aria-label={`Go to ${scene.title}`}
      aria-current={current ? "true" : undefined}
      title={scene.title}
      onClick={() => onGo()}
      // Scrub: dragging across frames with the button held flies quickly to each one.
      onPointerEnter={(e) => e.buttons === 1 && e.pointerType === "mouse" && onGo(260)}
      className={`relative h-7 w-12 shrink-0 overflow-hidden rounded-[3px] outline-offset-1 transition-[outline-color,opacity] duration-200 ${
        current ? "outline outline-[1.5px] outline-accent" : "opacity-70 hover:opacity-100"
      }`}
      style={{ background: tag ? `color-mix(in oklch, ${tag} 30%, var(--bg-elev-2))` : "var(--bg-elev-2)" }}
    >
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- blob/object URLs from the asset store
        <img src={src} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover opacity-80" />
      )}
      <span className="absolute bottom-0 left-1 font-display text-[10.5px] font-bold tabular-nums text-fg [text-shadow:0_1px_2px_oklch(0_0_0/0.8)]">
        {pad2(n)}
      </span>
    </button>
  );
}
