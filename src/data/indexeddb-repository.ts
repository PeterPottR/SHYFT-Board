import { openDB, type IDBPDatabase } from "idb";
import { COLLECTIONS, emptyDocState, type Collection } from "@/core/state";
import type { ChangeSet, ProjectRepository, ProjectSnapshot, ProjectSummary } from "./repository";

type AnyRecord = { id: string; projectId?: string | null };

const DB_VERSION = 1;
/** Gear profiles may be global (`projectId: null`); IndexedDB cannot index null, so they are stored under this key. */
const GLOBAL = "__global__";

/** Local-first storage: one object store per collection, indexed by projectId. */
export class IndexedDbRepository implements ProjectRepository {
  private dbPromise: Promise<IDBPDatabase> | null = null;

  constructor(private readonly dbName = "shyft-board") {}

  private db(): Promise<IDBPDatabase> {
    this.dbPromise ??= openDB(this.dbName, DB_VERSION, {
      upgrade(db) {
        for (const c of COLLECTIONS) {
          if (!db.objectStoreNames.contains(c)) db.createObjectStore(c, { keyPath: "id" }).createIndex("projectId", "_pid");
        }
      },
    });
    return this.dbPromise;
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const db = await this.db();
    const rows = (await db.getAll("projects")) as (ProjectSummary & { _pid: string })[];
    return rows
      .map(({ id, title, client, type, status, updatedAt }) => ({ id, title, client, type, status, updatedAt }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async loadProject(projectId: string): Promise<ProjectSnapshot | null> {
    const db = await this.db();
    if (!(await db.get("projects", projectId))) return null;
    const snap = emptyDocState();
    const tx = db.transaction([...COLLECTIONS], "readonly");
    await Promise.all(
      COLLECTIONS.map(async (c) => {
        const index = tx.objectStore(c).index("projectId");
        const rows = [...(await index.getAll(projectId)), ...(c === "gearProfiles" ? await index.getAll(GLOBAL) : [])];
        const target = snap[c] as Record<string, AnyRecord>;
        for (const row of rows as (AnyRecord & { _pid?: string })[]) {
          const record = { ...row };
          delete record._pid;
          target[record.id] = record;
        }
      }),
    );
    await tx.done;
    return snap;
  }

  async saveChanges(changes: ChangeSet): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([...COLLECTIONS], "readwrite");
    const ops: Promise<unknown>[] = [];
    for (const c of COLLECTIONS) {
      const store = tx.objectStore(c);
      for (const r of (changes.upserts[c] ?? []) as AnyRecord[]) {
        ops.push(store.put({ ...r, _pid: c === "projects" ? r.id : (r.projectId ?? GLOBAL) }));
      }
      for (const id of changes.deletes[c] ?? []) ops.push(store.delete(id));
    }
    await Promise.all([...ops, tx.done]);
  }

  async deleteProject(projectId: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([...COLLECTIONS], "readwrite");
    const ops: Promise<unknown>[] = [];
    for (const c of COLLECTIONS as readonly Collection[]) {
      const store = tx.objectStore(c);
      const keys = await store.index("projectId").getAllKeys(projectId);
      for (const k of keys) ops.push(store.delete(k));
    }
    await Promise.all([...ops, tx.done]);
  }
}
