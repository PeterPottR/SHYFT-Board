"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { getWorkspace, useDoc } from "@/state/workspace";
import { CanvasView } from "@/canvas/CanvasView";
import { seedPerfBoard } from "@/seed/perf";
import { ElementToolbar, SelectionToolbar, ZoomControls } from "./chrome/CanvasChrome";
import { SaveIndicator } from "./chrome/SaveIndicator";
import { useGlobalShortcuts } from "./chrome/useGlobalShortcuts";

type LoadState = "loading" | "ready" | "missing" | "error";

export function ProjectScreen({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const [load, setLoad] = useState<LoadState>("loading");
  const project = useDoc((s) => s.projects[projectId]);
  const [seeding, setSeeding] = useState<string | null>(null);
  useGlobalShortcuts();

  useEffect(() => {
    const { bus, repo, autosaver } = getWorkspace();
    let cancelled = false;
    void autosaver
      .flush()
      .then(() => repo.loadProject(projectId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap) return setLoad("missing");
        bus.replaceState(snap);
        setLoad("ready");
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!cancelled) setLoad("error");
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (load === "missing") return <Message text="Project not found in this browser." />;
  if (load === "error") return <Message text="Could not open the local database." />;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 items-center gap-3 border-b border-border px-4 text-sm">
        <Link href="/" className="text-fg-muted hover:text-fg">
          SHYFT Board
        </Link>
        <span className="text-fg-faint">/</span>
        <span className="font-medium">{project?.title ?? "…"}</span>
        <div className="ml-auto flex items-center gap-4">
          {process.env.NODE_ENV !== "production" && project && (
            <button
              className="text-xs text-fg-faint hover:text-fg"
              disabled={!!seeding}
              onClick={() => {
                setSeeding("Starting…");
                void seedPerfBoard(project.id, project.rootBoardId, setSeeding).finally(() =>
                  setTimeout(() => setSeeding(null), 1500),
                );
              }}
            >
              {seeding ?? "Add perf test board (dev)"}
            </button>
          )}
          <SaveIndicator />
        </div>
      </header>
      <main className="relative flex-1 overflow-hidden">
        {load === "ready" && project ? (
          <CanvasView key={project.rootBoardId} projectId={project.id} boardId={project.rootBoardId}>
            <SelectionToolbar />
            <ElementToolbar />
            <ZoomControls />
          </CanvasView>
        ) : (
          <div className="grid h-full place-items-center text-sm text-fg-faint">Loading…</div>
        )}
      </main>
    </div>
  );
}

function Message({ text }: { text: string }) {
  return (
    <div className="grid h-dvh place-items-center text-sm text-fg-muted">
      <div className="text-center">
        <p>{text}</p>
        <Link href="/" className="mt-3 inline-block text-accent">
          Back to projects
        </Link>
      </div>
    </div>
  );
}
