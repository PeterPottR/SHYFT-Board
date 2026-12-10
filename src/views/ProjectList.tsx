"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { newProjectRecords } from "@/core/board/factory";
import { createProject } from "@/core/commands";
import { systemClock } from "@/core/ids";
import { emptyDocState } from "@/core/state";
import type { ProjectSummary } from "@/data/repository";
import { localOnlyProjects, uploadLocalProjects } from "@/data/cloud/upload-local";
import { getWorkspace } from "@/state/workspace";
import { signOut, useSession } from "./auth/AuthGate";
import { Icon } from "./chrome/icons";
import { Wordmark } from "./chrome/Wordmark";

const HEADLINE = "on one canvas";

export function ProjectList() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [exampleStatus, setExampleStatus] = useState<string | null>(null);
  const [localOnly, setLocalOnly] = useState<ProjectSummary[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const session = useSession();

  // cacheComponents keeps this screen's state across client navigation (Activity), and effects re-run when it
  // is shown again: reset the form so a second project or example can be created after going back.
  useEffect(() => {
    const reset = () => {
      setCreating(false);
      setExampleStatus(null);
      setTitle("");
    };
    reset();
    return reset;
  }, []);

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

  async function example() {
    setExampleStatus("Starting…");
    try {
      const { createIndieExample } = await import("@/seed/indieExample");
      router.push(`/p/${await createIndieExample(setExampleStatus)}`);
    } catch (err) {
      console.error(err);
      setExampleStatus(null);
    }
  }

  async function remove(id: string) {
    await getWorkspace().repo.deleteProject(id);
    setProjects((list) => list?.filter((p) => p.id !== id) ?? null);
  }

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
    <div className="dot-grid min-h-dvh">
      <header className="anim-fade box-content flex h-16 items-center pt-[env(safe-area-inset-top)] border-b border-border px-6 sm:px-10">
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
            className="anim-rise block text-[clamp(30px,4.4vw,56px)] font-medium tracking-[-0.03em] text-fg"
            style={{ ["--d" as string]: "140ms" }}
          >
            Plan the shoot,
          </span>
          <span
            className="block mt-2 font-display text-[clamp(44px,8vw,104px)] font-extrabold uppercase tracking-[0.01em]"
            aria-label={HEADLINE}
          >
            {HEADLINE.split(" ").map((word, w, words) => {
              const offset = words.slice(0, w).join(" ").length + (w ? 1 : 0);
              // Letters animate one by one, but a word never breaks across lines.
              return (
                <Fragment key={w}>
                  {w > 0 && " "}
                  <span className="inline-block whitespace-nowrap" aria-hidden>
                    {[...word].map((ch, i) => (
                      <span key={i} className="anim-letter" style={{ ["--i" as string]: offset + i, ["--d" as string]: "260ms" }}>
                        {ch}
                      </span>
                    ))}
                  </span>
                </Fragment>
              );
            })}
          </span>
        </h1>
        <p
          className="anim-rise mt-6 max-w-[52ch] text-[15px] leading-relaxed text-fg-muted"
          style={{ ["--d" as string]: "520ms" }}
        >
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
              placeholder="e.g. Launch film"
              aria-label="New project title"
              className="mt-2 block w-full border-b border-fg-faint bg-transparent pb-2 text-lg outline-none transition-colors placeholder:text-fg-faint focus:border-accent"
            />
          </label>
          <button
            disabled={creating}
            className="label-caps h-11 rounded-full bg-brand px-6 text-white transition-[background-color,transform] duration-300 ease-cine hover:bg-brand-hover active:scale-[0.97] disabled:opacity-60"
          >
            Create project
          </button>
        </form>

        <section className="mt-20">
          <div
            className="anim-fade flex items-baseline justify-between border-b border-border pb-3"
            style={{ ["--d" as string]: "700ms" }}
          >
            <h2 className="label-caps text-fg-muted">Projects</h2>
            <button
              onClick={() => void example()}
              disabled={!!exampleStatus}
              className="label-caps ml-auto mr-4 text-fg-muted transition-colors hover:text-accent disabled:text-fg-faint"
            >
              {exampleStatus ?? "+ Example board"}
            </button>
            <span className="font-mono text-xs tabular-nums text-fg-faint">
              {projects ? String(projects.length).padStart(2, "0") : ""}
            </span>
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
                className="label-caps rounded-full border border-border-strong px-4 py-2 text-fg transition-colors hover:border-accent hover:text-accent disabled:opacity-60"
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
              <li
                key={p.id}
                className="anim-rise-sm group/row relative"
                style={{ ["--i" as string]: Math.min(i, 12), ["--d" as string]: "760ms" }}
              >
                <Link
                  href={`/p/${p.id}`}
                  className="row-sweep group grid grid-cols-[1fr_auto] items-baseline gap-4 border-b border-border py-5 pr-12 outline-none"
                >
                  <span className="min-w-0 transition-transform duration-500 ease-cine group-hover:translate-x-1">
                    <span className="block truncate text-xl font-medium tracking-tight">{p.title}</span>
                    {p.client && <span className="mt-1 block truncate text-sm text-fg-muted">{p.client}</span>}
                  </span>
                  <span className="label-caps whitespace-nowrap text-fg-faint">
                    {p.sharedWithMe && <span className="text-accent">Shared with you · </span>}
                    {p.status} · <time dateTime={p.updatedAt}>{formatEdited(p.updatedAt)}</time>
                  </span>
                </Link>
                {/* Only the owner deletes a project; an editor of a shared one cannot. */}
                {!p.sharedWithMe && <DeleteProject title={p.title} onDelete={() => remove(p.id)} />}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

const dateFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false });

/** "14:05" today, "Nov 28" otherwise. */
function formatEdited(iso: string): string {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeFmt.format(d) : dateFmt.format(d);
}

/** Trash button on the row; asks inline before deleting (no modal). */
function DeleteProject({ title, onDelete }: { title: string; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirm) {
    return (
      <button
        onClick={() => setConfirm(true)}
        aria-label={`Delete project ${title}`}
        title="Delete project"
        className="absolute right-0 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-fg-faint opacity-0 transition-[opacity,color,background-color] duration-200 hover:bg-bg-elev-2 hover:text-danger focus-visible:opacity-100 group-hover/row:opacity-100 max-sm:opacity-100"
      >
        <Icon name="trash" size={16} />
      </button>
    );
  }
  return (
    <div
      className="anim-fade absolute inset-y-0 right-0 flex items-center gap-2 bg-bg pl-4"
      onKeyDown={(e) => e.key === "Escape" && setConfirm(false)}
    >
      <span className="hidden text-sm text-fg-muted sm:inline">Delete this project?</span>
      <button
        autoFocus
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onDelete().catch((err: unknown) => {
            console.error(err);
            setBusy(false);
            setConfirm(false);
          });
        }}
        className="label-caps rounded-full bg-brand px-3 py-2 text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
      >
        Delete
      </button>
      <button onClick={() => setConfirm(false)} className="label-caps px-2 py-2 text-fg-muted hover:text-fg">
        Cancel
      </button>
    </div>
  );
}
