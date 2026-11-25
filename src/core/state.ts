import type { BoardRecord, CommentRecord, ConnectorRecord, ElementRecord, ProjectRecord } from "./board/records";
import type { GearProfileRecord, SceneRecord, ScriptVersionRecord, ShootDayRecord, ShotRecord } from "./production/records";

/**
 * The persisted document state: normalized maps keyed by id. Everything here is undoable and saved.
 * UI-only state (camera, selection, open panels) lives outside, in the canvas / view stores.
 */
export interface DocState {
  projects: Record<string, ProjectRecord>;
  boards: Record<string, BoardRecord>;
  elements: Record<string, ElementRecord>;
  connectors: Record<string, ConnectorRecord>;
  comments: Record<string, CommentRecord>;
  scenes: Record<string, SceneRecord>;
  shots: Record<string, ShotRecord>;
  scriptVersions: Record<string, ScriptVersionRecord>;
  shootDays: Record<string, ShootDayRecord>;
  gearProfiles: Record<string, GearProfileRecord>;
}

export type Collection = keyof DocState;
export type RecordOf<C extends Collection> = DocState[C][string];

export const COLLECTIONS: readonly Collection[] = [
  "projects",
  "boards",
  "elements",
  "connectors",
  "comments",
  "scenes",
  "shots",
  "scriptVersions",
  "shootDays",
  "gearProfiles",
] as const;

export function emptyDocState(): DocState {
  return {
    projects: {},
    boards: {},
    elements: {},
    connectors: {},
    comments: {},
    scenes: {},
    shots: {},
    scriptVersions: {},
    shootDays: {},
    gearProfiles: {},
  };
}

export function isCollection(key: unknown): key is Collection {
  return typeof key === "string" && (COLLECTIONS as readonly string[]).includes(key);
}
