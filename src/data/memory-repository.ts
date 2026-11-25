import { COLLECTIONS, emptyDocState, type Collection, type DocState } from "@/core/state";
import type { ChangeSet, ProjectRepository, ProjectSnapshot, ProjectSummary } from "./repository";

type AnyRecord = { id: string; projectId?: string | null };

/** In-memory adapter: tests, SSR-safe fallback, and the reference behaviour other adapters must match. */
export class MemoryRepository implements ProjectRepository {
  private readonly data = emptyDocState();

  async listProjects(): Promise<ProjectSummary[]> {
    return Object.values(this.data.projects)
      .map(({ id, title, client, type, status, updatedAt }) => ({ id, title, client, type, status, updatedAt }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async loadProject(projectId: string): Promise<ProjectSnapshot | null> {
    if (!this.data.projects[projectId]) return null;
    const snap = emptyDocState();
    for (const c of COLLECTIONS) {
      const target = snap[c] as Record<string, AnyRecord>;
      for (const r of Object.values(this.data[c] as Record<string, AnyRecord>)) {
        const owned =
          c === "projects" ? r.id === projectId : r.projectId === projectId || (c === "gearProfiles" && r.projectId === null);
        if (owned) target[r.id] = structuredClone(r);
      }
    }
    return snap;
  }

  async saveChanges(changes: ChangeSet): Promise<void> {
    for (const c of COLLECTIONS) {
      const map = this.data[c] as Record<string, AnyRecord>;
      for (const r of (changes.upserts[c] ?? []) as AnyRecord[]) map[r.id] = structuredClone(r);
      for (const id of changes.deletes[c] ?? []) delete map[id];
    }
  }

  async deleteProject(projectId: string): Promise<void> {
    for (const c of COLLECTIONS) {
      const map = this.data[c as Collection] as Record<string, AnyRecord>;
      for (const r of Object.values(map)) if (r.projectId === projectId || r.id === projectId) delete map[r.id];
    }
  }

  /** Test helper. */
  dump(): DocState {
    return structuredClone(this.data);
  }
}
