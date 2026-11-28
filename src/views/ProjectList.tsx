"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { newProjectRecords } from "@/core/board/factory";
import { createProject } from "@/core/commands";
import { systemClock } from "@/core/ids";
import { emptyDocState } from "@/core/state";
import type { ProjectSummary } from "@/data/repository";
import { localOnlyProjects, uploadLocalProjects } from "@/data/cloud/upload-local";
import { getWorkspace } from "@/state/workspace";
import { signOut, useSession } from "./auth/AuthGate";
import { Wordmark } from "./chrome/Wordmark";

const HEADLINE = "on one canvas";

export function ProjectList() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [localOnly, setLocalOnly] = useState<ProjectSummary[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const session = useSession();

  useEffect(() => {
    const { repo, cloud } = getWorkspace();
    let alive = true;
    const refresh = () =>
      repo.listProjects().then(
        (list) => {
          if (!alive) return;
          setProjects(list);
          if (cloud) void localOnlyProjects(new Set(list.map((p) => p.id))).then((l) => alive && setLocalOnly(l));
        },
        (err: unknown) => {
          console.error(err);
          if (alive) setProjects([]);
        },
      );
    void refresh();
    // Live: projects created or renamed on another device appear here without a reload.
    const unsubscribe = cloud?.repo.subscribeProjectList(() => void refresh());
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, []);

  async function upload() {
    const { cloud, repo } = getWorkspace();
    if (!cloud) return;
    try {
      await uploadLocalProjects(
        localOnly.map((p) => p.id),
        cloud,
        (n) => setUploading(`Uploading ${n}/${localOnly.length}…`),
      );
      const list = await repo.listProjects();
      setProjects(list);
      setLocalOnly(await localOnlyProjects(new Set(list.map((p) => p.id))));
      setUploading(null);
    } catch (err) {
      console.error(err);
      setUploading("Upload failed, try again");
    }
  }

  async function create() {
    setCreating(true);
    const { bus, autosaver } = getWorkspace();
    const records = newProjectRecords({ title: title.trim() || "Untitled project", now: systemClock() });
    bus.replaceState(emptyDocState());
    bus.dispatch(createProject(records), { history: false });
    autosaver.markAllDirty();
    await autosaver.flush();
    router.push(`/p/${records.project.id}`);
  }

  return (
    <div className="min-h-dvh">
      <header className="anim-fade flex h-16 items-center border-b border-border px-6 sm:px-10">
        <Wordmark />
        {session ? (
          <span className="ml-auto flex items-center gap-5">
            <span className="hidden text-xs text-fg-faint sm:inline">{session.user.email}</span>
            <button onClick={() => void signOut()} className="label-caps text-fg-muted transition-colors hover:text-accent">
              Sign out
            </button>
          </span>
        ) : (
          <span className="label-caps ml-auto text-fg-faint">Local workspace</span>
        )}
      </header>

      <main className="mx-auto w-full max-w-5xl px-6 pb-24 pt-16 sm:px-10 sm:pt-24">
        <p className="eyebrow anim-rise" style={{ ["--d" as string]: "80ms" }}>
          Pre-production
        </p>
        <h1 className="mt-6 leading-[0.9]">
          <span
            className="anim-rise block font-serif text-[clamp(34px,5vw,64px)] italic text-fg"
            style={{ ["--d" as string]: "140ms" }}
          >
            Plan the shoot,
          </span>
          <span className="block font-display text-[clamp(44px,8vw,104px)] font-bold uppercase tracking-[-0.02em]" aria-label={HEADLINE}>
            {[...HEADLINE].map((ch, i) => (
              <span key={i} className="anim-letter" aria-hidden style={{ ["--i" as string]: i, ["--d" as string]: "260ms" }}>
                {ch === " " ? " " : ch}
              </span>
            ))}
          </span>
        </h1>
        <p className="anim-rise mt-6 max-w-[52ch] text-[15px] leading-relaxed text-fg-muted" style={{ ["--d" as string]: "520ms" }}>
          References, notes, shot lists and scenes on an infinite board.{" "}
          {session ? "Synced live across your devices." : "Stored in this browser."}
        </p>

        <form
          className="anim-rise mt-12 flex max-w-2xl items-end gap-3"
          style={{ ["--d" as string]: "620ms" }}
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="flex-1">
            <span className="label-caps text-fg-faint">New project</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Product Launch Film"
              aria-label="New project title"
              className="mt-2 block w-full border-b border-border-strong bg-transparent pb-2 text-lg outline-none transition-colors placeholder:text-fg-faint focus:border-accent"
            />
          </label>
          <button
            disabled={creating}
            className="label-caps h-11 rounded-[var(--radius)] bg-brand px-6 text-white transition-[background-color,transform] duration-300 ease-cine hover:bg-brand-hover active:scale-[0.97] disabled:opacity-60"
          >
            Create project
          </button>
        </form>

        <section className="mt-20">
          <div className="anim-fade flex items-baseline justify-between border-b border-border pb-3" style={{ ["--d" as string]: "700ms" }}>
            <h2 className="label-caps text-fg-muted">Projects</h2>
            <span className="text-xs tabular-nums text-fg-faint">{projects ? String(projects.length).padStart(2, "0") : ""}</span>
          </div>
          {localOnly.length > 0 && (
            <div className="anim-rise-sm flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 text-sm">
              <span className="text-fg-muted">
                {localOnly.length} project{localOnly.length > 1 ? "s" : ""} saved only in this browser:{" "}
                <span className="text-fg">{localOnly.map((p) => p.title).join(", ")}</span>
              </span>
              <button
                onClick={() => void upload()}
                disabled={!!uploading && uploading.startsWith("Uploading")}
                className="label-caps rounded-[var(--radius)] border border-border-strong px-4 py-2 text-fg transition-colors hover:border-accent hover:text-accent disabled:opacity-60"
              >
                {uploading ?? "Upload to cloud"}
              </button>
            </div>
          )}
          <ul>
            {projects === null && <li className="py-5 text-sm text-fg-faint">Loading…</li>}
            {projects?.length === 0 && (
              <li className="anim-rise-sm py-8 text-sm text-fg-muted" style={{ ["--d" as string]: "760ms" }}>
                No projects yet. Name one above and press <kbd className="text-fg">Enter</kbd>.
              </li>
            )}
            {projects?.map((p, i) => (
              <li key={p.id} className="anim-rise-sm" style={{ ["--i" as string]: Math.min(i, 12), ["--d" as string]: "760ms" }}>
                <Link
                  href={`/p/${p.id}`}
                  className="row-sweep group grid grid-cols-[3rem_1fr_auto] items-baseline gap-4 border-b border-border py-5 outline-none"
                >
                  <span className="text-xs tabular-nums text-fg-faint transition-colors duration-300 group-hover:text-accent">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="truncate text-xl font-medium tracking-tight transition-transform duration-500 ease-cine group-hover:translate-x-1">
                    {p.title}
                  </span>
                  <span className="label-caps text-fg-faint">
                    {p.type} · {p.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
