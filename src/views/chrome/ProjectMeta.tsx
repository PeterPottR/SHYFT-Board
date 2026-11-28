"use client";

import { useState } from "react";
import { updateProject } from "@/core/commands";
import { ProjectStatus, type ProjectRecord } from "@/core/board/records";
import { getWorkspace } from "@/state/workspace";

/** Header title: click to rename (Enter / blur saves, Escape cancels). Undoable like any edit. */
export function ProjectTitle({ project }: { project: ProjectRecord }) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        title="Rename project"
        className="anim-fade min-w-0 truncate rounded-[4px] px-1.5 py-0.5 text-left font-medium tracking-tight transition-colors hover:bg-bg-elev-2"
      >
        {project.title}
      </button>
    );
  }
  const commit = (value: string) => {
    setEditing(false);
    const title = value.trim();
    if (title && title !== project.title)
      getWorkspace().bus.dispatch(updateProject({ id: project.id, patch: { title } }), { label: "Rename project" });
  };
  return (
    <input
      autoFocus
      defaultValue={project.title}
      aria-label="Project title"
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => commit(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation(); // keep canvas shortcuts (N, H, ⌫…) out of the field
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setEditing(false);
      }}
      className="min-w-0 max-w-md flex-1 rounded-[4px] border border-accent/60 bg-bg-elev px-1.5 py-0.5 font-medium tracking-tight outline-none"
    />
  );
}

/** Production status as a compact select in the header. */
export function ProjectStatusSelect({ project }: { project: ProjectRecord }) {
  return (
    <select
      value={project.status}
      aria-label="Project status"
      onChange={(e) =>
        getWorkspace().bus.dispatch(
          updateProject({ id: project.id, patch: { status: e.target.value as ProjectRecord["status"] } }),
        )
      }
      className="label-caps hidden cursor-pointer rounded-[4px] border border-border bg-bg py-1 pl-2 pr-1 text-fg-muted outline-none transition-colors hover:border-border-strong hover:text-fg sm:block"
    >
      {ProjectStatus.options.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}
