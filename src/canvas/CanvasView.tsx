"use client";

import { useEffect, useRef, useState } from "react";
import { useDoc } from "@/state/workspace";
import { ConnectorLayer } from "./ConnectorLayer";
import { ElementNode } from "./ElementNode";
import { InputController } from "./input";
import { useCanvasKeyboard, zoomToFit } from "./keyboard";
import { Guides, Marquee, SelectionOverlay } from "./Overlays";
import { CanvasContext, CanvasRuntime, useVisibleIds } from "./runtime";
import { useSelection } from "./stores";

const cameraKey = (boardId: string) => `shyft-board:camera:${boardId}`;

/**
 * The infinite canvas for one board: a viewport with a single transformed world layer.
 * Cards are DOM nodes, connectors one SVG, all positioned in world space.
 */
export function CanvasView({
  projectId,
  boardId,
  readOnly = false,
  children,
}: {
  projectId: string;
  boardId: string;
  readOnly?: boolean;
  children?: React.ReactNode;
}) {
  const [rt] = useState(() => new CanvasRuntime(projectId, boardId, readOnly));
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState<InputController | null>(null);
  useCanvasKeyboard(rt, input);

  // Camera ↔ DOM, viewport size, persisted camera per board.
  useEffect(() => {
    const vp = viewportRef.current!;
    rt.camera.attach(worldRef.current, vp);
    const ro = new ResizeObserver(([entry]) => rt.camera.setViewport(entry.contentRect.width, entry.contentRect.height));
    ro.observe(vp);
    rt.camera.setViewport(vp.clientWidth, vp.clientHeight);

    let restored = false;
    try {
      const saved = localStorage.getItem(cameraKey(boardId));
      if (saved) {
        rt.camera.set(JSON.parse(saved));
        restored = true;
      }
    } catch {
      /* storage unavailable: start fresh */
    }
    rt.syncIndex(useDoc.getState().elements);
    if (!restored) {
      if (rt.index.size) zoomToFit(rt);
      else rt.camera.set({ x: vp.clientWidth / 2, y: vp.clientHeight / 2, zoom: 1 });
    }
    rt.cullNow();

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const unsub = rt.camera.subscribe((c) => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        try {
          localStorage.setItem(cameraKey(boardId), JSON.stringify(c));
        } catch {
          /* ignore */
        }
      }, 300);
    });

    const controller = new InputController(rt, vp);
    const detach = controller.attach();
    setInput(controller);
    return () => {
      ro.disconnect();
      unsub();
      detach();
      clearTimeout(saveTimer);
      rt.camera.attach(null, null);
    };
  }, [rt, boardId]);

  // Keep the spatial index in sync with the document.
  useEffect(() => useDoc.subscribe((s) => rt.syncIndex(s.elements)), [rt]);
  // Never cull the selection or the card being edited.
  useEffect(() => useSelection.subscribe((s) => rt.pin(s.editingId ? [...s.ids, s.editingId] : s.ids)), [rt]);

  return (
    <CanvasContext.Provider value={rt}>
      <div
        ref={viewportRef}
        data-canvas-viewport
        className={`canvas-surface relative h-full w-full touch-none select-none overflow-hidden ${readOnly ? "cursor-grab active:cursor-grabbing" : ""}`}
        style={{
          backgroundColor: "transparent", // page bg or the project mood layer shows through
          backgroundImage: "radial-gradient(circle, oklch(0.9 0.01 22 / 0.08) 1px, transparent 1.2px)",
          backgroundSize: "var(--grid-size, 24px) var(--grid-size, 24px)",
          backgroundPosition: "var(--grid-x, 0) var(--grid-y, 0)",
        }}
      >
        <div ref={worldRef} className="absolute left-0 top-0 origin-top-left" style={{ willChange: "transform" }}>
          <ConnectorLayer />
          <VisibleElements />
          <SelectionOverlay />
          <Guides />
        </div>
        <Marquee />
      </div>
      {children}
    </CanvasContext.Provider>
  );
}

function VisibleElements() {
  const ids = useVisibleIds();
  return ids.map((id) => <ElementNode key={id} id={id} />);
}
