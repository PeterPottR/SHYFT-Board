"use client";

import { create } from "zustand";
import { CommandBus, createCommandRegistry, type StateHost } from "@/core/commands";
import { emptyDocState, type DocState } from "@/core/state";
import { Autosaver, type SaveStatus } from "@/data/autosave";
import { IndexedDbRepository } from "@/data/indexeddb-repository";
import type { ProjectRepository } from "@/data/repository";
import { elementRegistry } from "@/elements/registry";

/** React-facing document store. Components select single records: `useDoc((s) => s.elements[id])`. */
export const useDoc = create<DocState>(() => emptyDocState());

interface WorkspaceMeta {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  saveStatus: SaveStatus;
}

/** Small derived store for chrome (undo buttons, saved indicator), so it never re-renders the canvas. */
export const useWorkspaceMeta = create<WorkspaceMeta>(() => ({ canUndo: false, canRedo: false, saveStatus: "idle" }));

export interface Workspace {
  bus: CommandBus;
  repo: ProjectRepository;
  autosaver: Autosaver;
}

let workspace: Workspace | null = null;

/** Client-side singleton wiring: store host → CommandBus → Autosaver → repository. */
export function getWorkspace(): Workspace {
  if (workspace) return workspace;
  const host: StateHost = { get: () => useDoc.getState(), set: (s) => useDoc.setState(s, true) };
  const registry = createCommandRegistry((type) => elementRegistry.find(type)?.handler);
  const bus = new CommandBus(host, registry);
  const repo = new IndexedDbRepository();
  const autosaver = new Autosaver(bus, repo);

  const syncMeta = () =>
    useWorkspaceMeta.setState({
      canUndo: bus.history.canUndo,
      canRedo: bus.history.canRedo,
      undoLabel: bus.history.undoLabel,
      redoLabel: bus.history.redoLabel,
    });
  bus.subscribe(syncMeta);
  autosaver.onStatus((saveStatus) => useWorkspaceMeta.setState({ saveStatus }));
  if (typeof window !== "undefined") window.addEventListener("pagehide", () => void autosaver.flush());

  workspace = { bus, repo, autosaver };
  return workspace;
}
