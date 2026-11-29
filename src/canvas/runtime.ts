"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { ElementRecord } from "@/core/board/records";
import { Camera } from "./camera";
import { inflate } from "./geometry";
import { SpatialIndex } from "./spatialIndex";

export type Lod = "low" | "mid" | "high";
// Text stays readable down to ~20% (14px is ~3px on screen there); below that cards draw skeletons.
export const lodFor = (zoom: number): Lod => (zoom < 0.2 ? "low" : zoom < 1 ? "mid" : "high");

/**
 * Per-mounted-board engine state: camera, spatial index and the culled visible set.
 * Not React state; components subscribe to narrow slices.
 */
export class CanvasRuntime {
  readonly camera = new Camera();
  readonly index = new SpatialIndex();
  private visible: readonly string[] = [];
  private readonly visibleListeners = new Set<() => void>();
  private lastElements: Record<string, ElementRecord> | null = null;
  private cullFrame = 0;
  private pinned = new Set<string>();

  constructor(
    readonly projectId: string,
    readonly boardId: string,
    /** View-only (shared link): drags pan, nothing can be created or changed. */
    readonly readOnly = false,
  ) {
    this.camera.subscribe(() => this.scheduleCull());
  }

  /** Incremental index sync: only records whose object identity changed are re-indexed. */
  syncIndex(elements: Record<string, ElementRecord>): void {
    if (elements === this.lastElements) return;
    const prev = this.lastElements ?? {};
    for (const id in elements) {
      const el = elements[id];
      if (el.boardId !== this.boardId) {
        if (this.index.has(id)) this.index.delete(id);
        continue;
      }
      if (prev[id] !== el) this.index.set(id, el);
    }
    for (const id in prev) if (!elements[id]) this.index.delete(id);
    this.lastElements = elements;
    // Synchronous, so a just-created card renders (and can take focus) in the same tick.
    this.cullNow();
  }

  /** Keep these rendered even when off-screen (selection, editing). */
  pin(ids: Iterable<string>): void {
    this.pinned = new Set(ids);
    this.scheduleCull();
  }

  getVisible = (): readonly string[] => this.visible;

  subscribeVisible = (listener: () => void): (() => void) => {
    this.visibleListeners.add(listener);
    return () => this.visibleListeners.delete(listener);
  };

  cullNow(): void {
    const view = this.camera.visibleWorldRect();
    const ids = this.index.query(inflate(view, Math.max(view.w, view.h) * 0.35));
    for (const id of this.pinned) if (this.index.has(id)) ids.add(id);
    const next = [...ids].sort();
    if (next.length === this.visible.length && next.every((id, i) => id === this.visible[i])) return;
    this.visible = next;
    for (const l of this.visibleListeners) l();
  }

  private scheduleCull(): void {
    if (this.cullFrame || typeof requestAnimationFrame === "undefined") return;
    this.cullFrame = requestAnimationFrame(() => {
      this.cullFrame = 0;
      this.cullNow();
    });
  }
}

export const CanvasContext = createContext<CanvasRuntime | null>(null);

export function useCanvas(): CanvasRuntime {
  const rt = useContext(CanvasContext);
  if (!rt) throw new Error("useCanvas outside CanvasView");
  return rt;
}

export function useVisibleIds(): readonly string[] {
  const rt = useCanvas();
  return useSyncExternalStore(rt.subscribeVisible, rt.getVisible, rt.getVisible);
}

/** Re-renders only when the zoom crosses a level-of-detail threshold. */
export function useLod(): Lod {
  const { camera } = useCanvas();
  const get = () => lodFor(camera.value.zoom);
  return useSyncExternalStore((l) => camera.subscribe(l), get, get);
}

/** True while zoom is above `min`; re-renders only when that flips, so it is cheap per card. */
export function useZoomAbove(min: number): boolean {
  const { camera } = useCanvas();
  const get = () => camera.value.zoom > min;
  return useSyncExternalStore((l) => camera.subscribe(l), get, get);
}

/** Raw zoom, for chrome that must scale every frame (handles, zoom %). */
export function useZoom(): number {
  const { camera } = useCanvas();
  const get = () => camera.value.zoom;
  return useSyncExternalStore((l) => camera.subscribe(l), get, get);
}
