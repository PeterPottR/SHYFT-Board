"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { newProjectRecords } from "@/core/board/factory";
import { createProject } from "@/core/commands";
import { systemClock } from "@/core/ids";
import { emptyDocState } from "@/core/state";
import type { ProjectSummary } from "@/data/repository";
import { getWorkspace } from "@/state/workspace";

export function ProjectList() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [title, setTitle] = useState("");

  useEffect(() => {
    getWorkspace()
      .repo.listProjects()
      .then(setProjects, () => setProjects([]));
  }, []);

  async function create() {
    const { bus, autosaver } = getWorkspace();
    const records = newProjectRecords({ title: title.trim() || "Untitled project", now: systemClock() });
    bus.replaceState(emptyDocState());
    bus.dispatch(createProject(records), { history: false });
    autosaver.markAllDirty();
    await autosaver.flush();
    router.push(`/p/${records.project.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">SHYFT Board</h1>
      <p className="mt-1 text-sm text-fg-muted">Pre-production canvas. Projects are stored locally in this browser.</p>

      <form
        className="mt-8 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New project title"
          aria-label="New project title"
          className="flex-1 rounded-[var(--radius)] border border-border bg-bg-elev px-3 py-2 text-sm outline-none placeholder:text-fg-faint focus:border-border-strong"
        />
        <button className="rounded-[var(--radius)] bg-accent px-4 py-2 text-sm font-medium text-black hover:brightness-110">
          Create project
        </button>
      </form>

      <ul className="mt-8 divide-y divide-border rounded-[var(--radius)] border border-border bg-bg-elev">
        {projects === null && <li className="px-4 py-3 text-sm text-fg-faint">Loading…</li>}
        {projects?.length === 0 && (
          <li className="px-4 py-3 text-sm text-fg-faint">No projects yet. Create your first one above.</li>
        )}
        {projects?.map((p) => (
          <li key={p.id}>
            <Link href={`/p/${p.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-bg-elev-2">
              <span className="text-sm font-medium">{p.title}</span>
              <span className="text-xs uppercase tracking-wide text-fg-faint">
                {p.type} · {p.status}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
