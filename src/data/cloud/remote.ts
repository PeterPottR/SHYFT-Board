import type { z } from "zod";
import { BoardRecord, CommentRecord, ConnectorRecord, ElementRecord, ProjectRecord } from "@/core/board/records";
import { GearProfileRecord, SceneRecord, ScriptVersionRecord, ShootDayRecord, ShotRecord } from "@/core/production/records";
import { isCollection, type Collection, type DocState } from "@/core/state";

/** A `board_records` row as it comes from Supabase (select or realtime payload). */
export interface RemoteRow {
  collection: string;
  id: string;
  data: unknown;
  deleted: boolean;
  client_id?: string | null;
}

const SCHEMAS: Record<Collection, z.ZodType> = {
  projects: ProjectRecord,
  boards: BoardRecord,
  elements: ElementRecord,
  connectors: ConnectorRecord,
  comments: CommentRecord,
  scenes: SceneRecord,
  shots: ShotRecord,
  scriptVersions: ScriptVersionRecord,
  shootDays: ShootDayRecord,
  gearProfiles: GearProfileRecord,
};

/**
 * Merges rows from the database into a document draft. DB rows are a trust boundary: each record is
 * zod-validated and skipped (not half-applied) if it does not match its collection's schema.
 * Returns how many rows were applied.
 */
export function applyRemoteRows(draft: DocState, rows: readonly RemoteRow[]): number {
  let applied = 0;
  for (const row of rows) {
    if (!isCollection(row.collection)) continue;
    const target = draft[row.collection] as Record<string, unknown>;
    if (row.deleted) {
      if (row.id in target) {
        delete target[row.id];
        applied++;
      }
      continue;
    }
    const parsed = SCHEMAS[row.collection].safeParse(row.data);
    if (!parsed.success || (parsed.data as { id: string }).id !== row.id) {
      console.warn(`Skipped invalid synced ${row.collection} record ${row.id}`);
      continue;
    }
    target[row.id] = parsed.data;
    applied++;
  }
  return applied;
}
