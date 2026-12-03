"use client";

import { use, useEffect, useState } from "react";
import { CanvasView } from "@/canvas/CanvasView";
import { PublicAssetStore, shareBase } from "@/data/cloud/share";
import { parseSnapshot } from "@/data/cloud/share-snapshot";
import { getWorkspace, useDoc } from "@/state/workspace";
import { BackgroundLayer } from "./BackgroundLayer";
import { ZoomControls } from "./chrome/CanvasChrome";
import { FullscreenButton } from "./chrome/FullscreenButton";
import { CommandPalette } from "./command/CommandPalette";
import { PlayGlyph, PRESENT_EVENT, Presenter } from "./present/Presenter";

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
  const [present] = useState(() => typeof window !== "undefined" && new URLSearchParams(location.search).get("present") === "1");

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
      <header data-chrome className="anim-drop-sm relative z-10 box-content flex h-12 items-center gap-4 border-b border-border bg-bg px-4 pt-[env(safe-area-inset-top)] text-sm max-sm:gap-2.5 max-sm:px-3">
        <span className="flex items-baseline gap-3" aria-label="SHYFT Board">
          <span className="wordmark text-[13px] text-fg">SHYFT</span>
          <span className="font-serif text-[15px] italic text-fg-muted">Board</span>
        </span>
        <span className="h-4 w-px bg-border-strong" />
        <span className="min-w-0 truncate font-medium tracking-tight">{project?.title ?? ""}</span>
        <span className="label-caps shrink-0 whitespace-nowrap rounded-[3px] border border-border px-1.5 py-0.5 text-fg-faint">View only</span>
        <div className="ml-auto flex items-center gap-3">
          {state === "ready" && (
            <button
              onClick={() => window.dispatchEvent(new Event(PRESENT_EVENT))}
              title="Present: step through the board section by section"
              aria-label="Present"
              className="label-caps flex h-8 items-center gap-1.5 rounded-[4px] bg-brand px-2.5 text-white transition-colors hover:bg-brand-hover"
            >
              <PlayGlyph size={10} />
              <span className="max-sm:sr-only">Present</span>
            </button>
          )}
          <FullscreenButton />
        </div>
      </header>
      <main className="relative flex-1 overflow-hidden bg-bg">
        {state === "ready" && project ? (
          <>
            <BackgroundLayer projectId={project.id} />
            <CanvasView key={project.rootBoardId} projectId={project.id} boardId={project.rootBoardId} readOnly>
              <ZoomControls undo={false} />
              <Presenter autoStart={present} />
              <CommandPalette />
              {!present && <ViewerHint token={token} />}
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

/** One-time (per link) pill teaching a client how to move around, with a shortcut into the presenter. */
function ViewerHint({ token }: { token: string }) {
  const key = `shyft.hint.share.${token}`;
  // Rendered only after the snapshot loaded (client-side), so reading storage here is hydration-safe.
  const [show, setShow] = useState(() => {
    try {
      return !localStorage.getItem(key);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!show) return;
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    const t = setTimeout(() => setShow(false), 9000);
    return () => clearTimeout(t);
  }, [key, show]);
  if (!show) return null;
  return (
    <div
      role="status"
      className="anim-rise absolute left-1/2 top-4 z-10 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-bg-elev/90 py-1 pl-4 pr-1 text-xs text-fg-muted shadow-[0_12px_40px_oklch(0_0_0/0.55)] backdrop-blur"
      style={{ ["--d" as string]: "600ms" }}
    >
      <span className="whitespace-nowrap">
        Drag to pan <span className="text-fg-faint">·</span>{" "}
        <span className="pointer-coarse:hidden">scroll</span>
        <span className="hidden pointer-coarse:inline">pinch</span> to zoom <span className="text-fg-faint">·</span>
      </span>
      <button
        onClick={() => {
          setShow(false);
          window.dispatchEvent(new Event(PRESENT_EVENT));
        }}
        className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 font-medium text-fg transition-colors hover:bg-bg-elev-2"
      >
        <PlayGlyph size={9} /> Present
      </button>
      <button
        onClick={() => setShow(false)}
        aria-label="Dismiss"
        className="grid h-8 w-8 place-items-center rounded-full text-fg-faint transition-colors hover:bg-bg-elev-2 hover:text-fg"
      >
        ×
      </button>
    </div>
  );
}
