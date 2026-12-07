"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { cloudEnabled } from "@/data/cloud/client";
import { useLiveProject } from "@/state/useLiveProject";
import { getWorkspace, useDoc } from "@/state/workspace";
import { CanvasView } from "@/canvas/CanvasView";
import { seedPerfBoard } from "@/seed/perf";
import { ElementToolbar, EmptyBoardHint, SelectionToolbar, ZoomControls } from "./chrome/CanvasChrome";
import { ToolWheel } from "./chrome/ToolWheel";
import { FullscreenButton } from "./chrome/FullscreenButton";
import { Hints } from "./chrome/Hints";
import { FilmHud } from "./chrome/FilmHud";
import { Icon } from "./chrome/icons";
import { ShareButton } from "./chrome/SharePanel";
import { SaveIndicator } from "./chrome/SaveIndicator";
import { BackgroundButton } from "./chrome/BackgroundPanel";
import { BackgroundLayer } from "./BackgroundLayer";
import { ProjectStatusSelect, ProjectTitle } from "./chrome/ProjectMeta";
import { Wordmark } from "./chrome/Wordmark";
import { useGlobalShortcuts } from "./chrome/useGlobalShortcuts";
import { CommandPalette } from "./command/CommandPalette";
import { Brainstorm } from "./present/Brainstorm";
import { Presenter } from "./present/Presenter";

type LoadState = "loading" | "ready" | "missing" | "error";

export function ProjectScreen({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const [load, setLoad] = useState<LoadState>("loading");
  const project = useDoc((s) => s.projects[projectId]);
  const [seeding, setSeeding] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  useGlobalShortcuts();
  useLiveProject(projectId, load === "ready");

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

  if (load === "missing")
    return (
      <Message text={cloudEnabled ? "This project does not exist (or was deleted)." : "Project not found in this browser."} />
    );
  if (load === "error") return <Message text="Could not open the local database." />;

  return (
    <div className="flex h-dvh flex-col">
      <header className="anim-drop-sm relative z-10 box-content flex h-12 items-center pt-[env(safe-area-inset-top)] gap-4 border-b border-border bg-bg px-4 text-sm max-sm:gap-2 max-sm:px-3">
        <Wordmark compact />
        <span className="h-4 w-px shrink-0 bg-border-strong max-sm:hidden" />
        {project ? (
          <>
            <ProjectTitle project={project} />
            {/* Phones: status and background live in the ⋯ row below, so the title keeps its room. */}
            <span className="contents max-sm:hidden">
              <ProjectStatusSelect project={project} />
              <BackgroundButton projectId={project.id} />
            </span>
            <ShareButton projectId={project.id} />
            <button
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
              aria-label="Project options"
              title="Project options"
              className={`grid h-11 w-9 shrink-0 place-items-center rounded-full text-fg-muted sm:hidden ${moreOpen ? "bg-bg-elev-2 text-fg" : ""}`}
            >
              <Icon name="more" size={20} />
            </button>
          </>
        ) : (
          <span className="text-fg-faint">…</span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-4 max-sm:gap-2 max-sm:[&_[role=status]]:sr-only">
          {process.env.NODE_ENV !== "production" && project && (
            <button
              className="label-caps text-fg-faint transition-colors hover:text-fg"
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
          <FullscreenButton />
        </div>
      </header>
      {project && moreOpen && (
        <div className="anim-drop-sm relative z-10 flex items-center gap-3 border-b border-border bg-bg px-3 py-2 sm:hidden">
          <ProjectStatusSelect project={project} />
          <BackgroundButton projectId={project.id} />
        </div>
      )}
      <main className="relative flex-1 overflow-hidden bg-bg">
        {load === "ready" && project && <BackgroundLayer projectId={project.id} />}
        {load === "ready" && project ? (
          <CanvasView key={project.rootBoardId} projectId={project.id} boardId={project.rootBoardId}>
            <SelectionToolbar />
            <Hints />
            <FilmHud />
            <ElementToolbar />
            <ToolWheel />
            <ZoomControls />
            <EmptyBoardHint boardId={project.rootBoardId} />
            <Presenter button />
            <CommandPalette />
            <Brainstorm />
          </CanvasView>
        ) : (
          <div className="grid h-full place-items-center">
            <span className="label-caps pulse-dot text-fg-faint">Loading board</span>
          </div>
        )}
      </main>
    </div>
  );
}

function Message({ text }: { text: string }) {
  return (
    <div className="min-h-dvh">
      <header className="box-content flex h-12 items-center pt-[env(safe-area-inset-top)] border-b border-border px-4">
        <Wordmark compact />
      </header>
      <main className="mx-auto max-w-3xl px-6 pt-24 sm:px-10">
        <p className="eyebrow anim-rise">Not found</p>
        <p
          className="anim-rise mt-6 font-serif text-[clamp(30px,4vw,48px)] italic leading-tight"
          style={{ ["--d" as string]: "80ms" }}
        >
          {text}
        </p>
        <Link
          href="/"
          className="anim-rise label-caps mt-10 inline-block text-accent transition-colors hover:text-fg"
          style={{ ["--d" as string]: "160ms" }}
        >
          ← Back to projects
        </Link>
      </main>
    </div>
  );
}
