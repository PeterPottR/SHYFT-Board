import type { ProjectRecord } from "@/core/board/records";
import type { Collection, DocState, RecordOf } from "@/core/state";

/** Everything belonging to one project, in DocState shape. */
export type ProjectSnapshot = DocState;

export interface ProjectSummary {
  id: string;
  title: string;
  client: string;
  type: ProjectRecord["type"];
  status: ProjectRecord["status"];
  updatedAt: string;
  /** Cloud only: another account owns it and shared it with this one as an editor. */
  sharedWithMe?: boolean;
}

/** A batch of persisted changes derived from command patches. */
export interface ChangeSet {
  upserts: { [C in Collection]?: RecordOf<C>[] };
  deletes: { [C in Collection]?: string[] };
}

/**
 * Storage boundary. The app depends only on this interface; IndexedDB is today's adapter,
 * Supabase plugs in behind the same contract (TODO(phase-supabase)).
 */
export interface ProjectRepository {
  listProjects(): Promise<ProjectSummary[]>;
  loadProject(projectId: string): Promise<ProjectSnapshot | null>;
  /** Writes a change set atomically. Every record carries `projectId` (gear profiles may be global: null). */
  saveChanges(changes: ChangeSet): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
}

export function isEmptyChangeSet(c: ChangeSet): boolean {
  return Object.values(c.upserts).every((v) => !v?.length) && Object.values(c.deletes).every((v) => !v?.length);
}
