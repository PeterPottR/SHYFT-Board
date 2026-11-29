"use client";

import { use, useEffect, useState } from "react";
import { CanvasView } from "@/canvas/CanvasView";
import { PublicAssetStore, shareBase } from "@/data/cloud/share";
import { parseSnapshot } from "@/data/cloud/share-snapshot";
import { getWorkspace, useDoc } from "@/state/workspace";
import { BackgroundLayer } from "./BackgroundLayer";
import { ZoomControls } from "./chrome/CanvasChrome";
import { FullscreenButton } from "./chrome/FullscreenButton";

const REFRESH_MS = 30_000;

/**
 * What a client sees from a share link: the same board and layout, zoom and pan only.
 * The snapshot is untrusted public JSON, so it is validated record by record before it reaches the store.
 */
export function SharedBoard({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const project = useDoc((s) => Object.values(s.projects)[0]);
  const valid = /^[A-Za-z0-9]{20,64}$/.test(token);

  useEffect(() => {
    if (!valid) return;
    const ws = getWorkspace();
    ws.autosaver.dispose(); // a viewer never writes
    ws.assets = new PublicAssetStore(shareBase(token));
    let last = "";
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`${shareBase(token)}/board.json?v=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const text = await res.text();
        if (!alive || text === last) return;
        const snap = parseSnapshot(JSON.parse(text));
        if (!snap) throw new Error("Invalid snapshot");
        last = text;
        ws.bus.replaceState(snap);
        setState("ready");
      } catch (err) {
        console.warn("Shared board unavailable", err);
        if (alive && !last) setState("missing");
      }
    };
    void load();
    // Picks up the owner's edits while the link is open (published automatically on save).
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [token, valid]);

  if (!valid || state === "missing") {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="eyebrow anim-rise justify-center">Link unavailable</p>
          <p className="anim-rise mt-6 font-serif text-[clamp(28px,4vw,44px)] italic" style={{ ["--d" as string]: "80ms" }}>
            This board is no longer shared.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="anim-drop-sm relative z-10 box-content flex h-12 items-center gap-4 border-b border-border bg-bg px-4 pt-[env(safe-area-inset-top)] text-sm">
        <span className="flex items-baseline gap-3" aria-label="SHYFT Board">
          <span className="wordmark text-[13px] text-fg">SHYFT</span>
          <span className="font-serif text-[15px] italic text-fg-muted">Board</span>
        </span>
        <span className="h-4 w-px bg-border-strong" />
        <span className="min-w-0 truncate font-medium tracking-tight">{project?.title ?? ""}</span>
        <span className="label-caps rounded-[3px] border border-border px-1.5 py-0.5 text-fg-faint">View only</span>
        <div className="ml-auto flex items-center gap-3">
          <FullscreenButton />
        </div>
      </header>
      <main className="relative flex-1 overflow-hidden bg-bg">
        {state === "ready" && project ? (
          <>
            <BackgroundLayer projectId={project.id} />
            <CanvasView key={project.rootBoardId} projectId={project.id} boardId={project.rootBoardId} readOnly>
              <ZoomControls undo={false} />
            </CanvasView>
          </>
        ) : (
          <div className="grid h-full place-items-center">
            <span className="label-caps pulse-dot text-fg-faint">Loading board</span>
          </div>
        )}
      </main>
    </div>
  );
}
