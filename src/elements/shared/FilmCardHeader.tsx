"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Perforated film edge: a dark base strip with light 5×2px sprocket holes every 12px (like a negative's edge). */
const SPROCKET =
  "repeating-linear-gradient(90deg, transparent 0 4px, color-mix(in oklch, var(--fg) 20%, transparent) 4px 9px, transparent 9px 12px) 0 1px / 100% 2px no-repeat, var(--bg)";

/** Cards that already played their entrance (a form → view swap remounts the header). */
const snapped = new Set<string>();

/**
 * The film-tool family header: a 4px sprocket strip on the card's top edge, then one 28px row with the
 * kind in tracked caps, an optional index, a meta line and a right slot. Notes / checklists never get it.
 * Mounting it on a card created moments ago plays the "slate snap" entrance once.
 */
export function FilmCardHeader({
  id,
  createdAt,
  kind,
  index,
  meta,
  right,
}: {
  id: string;
  createdAt: string;
  kind: string;
  index?: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useSlateSnap(ref, id, createdAt);
  return (
    <header ref={ref} className="shrink-0">
      <div aria-hidden className="h-1" style={{ background: SPROCKET }} />
      <div className="flex h-7 items-center gap-2 px-3">
        <span className="label-caps shrink-0 text-[10.5px] leading-none text-fg-faint">{kind}</span>
        {index != null && (
          <span className="shrink-0 font-display text-[13px] font-bold leading-none tracking-tight text-fg">{index}</span>
        )}
        <span className="flex min-w-0 flex-1 items-center truncate text-[12px] tabular-nums text-fg-muted">{meta}</span>
        {right}
      </div>
    </header>
  );
}

/**
 * Clapper-slate entrance: the card drops a few px and its arm-like tilt snaps shut. Animates the independent
 * `translate` / `rotate` / `scale` properties (the card is positioned with `transform`), and overrides the
 * generic `el-fresh` pop-in for film cards. Skipped under prefers-reduced-motion.
 */
function useSlateSnap(ref: React.RefObject<HTMLElement | null>, id: string, createdAt: string) {
  useEffect(() => {
    if (snapped.has(id) || !(Date.now() - Date.parse(createdAt) < 1200)) return;
    snapped.add(id);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const card = ref.current?.closest<HTMLElement>("[data-el-id]");
    card?.animate(
      [
        { opacity: 0, translate: "0 -6px", rotate: "-2deg", scale: "1", transformOrigin: "0 100%" },
        { opacity: 1, translate: "0 1px", rotate: "0deg", scale: "1", transformOrigin: "0 100%", offset: 0.6 },
        { opacity: 1, translate: "0 0", rotate: "0deg", scale: "1", transformOrigin: "0 100%" },
      ],
      { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }, [ref, id, createdAt]);
}
