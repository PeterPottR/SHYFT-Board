import type { Patch } from "immer";
import { COLLECTIONS, isCollection, type Collection, type DocState, type RecordOf } from "@/core/state";
import type { ChangeSet } from "./repository";

/** Collects which records were touched, from Immer patch paths `[collection, id, ...]`. */
export class DirtyTracker {
  private readonly dirty = new Map<Collection, Set<string>>();

  add(patches: readonly Patch[]): void {
    for (const p of patches) {
      const [collection, id] = p.path;
      if (!isCollection(collection) || typeof id !== "string") continue;
      let set = this.dirty.get(collection);
      if (!set) this.dirty.set(collection, (set = new Set()));
      set.add(id);
    }
  }

  /** Marks everything in a state dirty (first save of a freshly created / imported project). */
  addAll(state: DocState): void {
    for (const c of COLLECTIONS) {
      const ids = Object.keys(state[c]);
      if (ids.length) this.dirty.set(c, new Set([...(this.dirty.get(c) ?? []), ...ids]));
    }
  }

  get size(): number {
    let n = 0;
    for (const s of this.dirty.values()) n += s.size;
    return n;
  }

  /** Resolves dirty ids against the current state: present → upsert, missing → delete. Clears the tracker. */
  drain(state: DocState): ChangeSet {
    const changes: ChangeSet = { upserts: {}, deletes: {} };
    for (const [collection, ids] of this.dirty) {
      const map = state[collection] as Record<string, RecordOf<typeof collection>>;
      const upserts: RecordOf<typeof collection>[] = [];
      const deletes: string[] = [];
      for (const id of ids) {
        if (map[id]) upserts.push(map[id]);
        else deletes.push(id);
      }
      if (upserts.length) (changes.upserts as Record<Collection, unknown[]>)[collection] = upserts;
      if (deletes.length) changes.deletes[collection] = deletes;
    }
    this.dirty.clear();
    return changes;
  }

  /** Puts a failed change set back so the next flush retries it. */
  restore(changes: ChangeSet): void {
    for (const c of COLLECTIONS) {
      const ids = [...(changes.upserts[c] ?? []).map((r) => r.id), ...(changes.deletes[c] ?? [])];
      if (!ids.length) continue;
      const set = this.dirty.get(c) ?? new Set<string>();
      ids.forEach((id) => set.add(id));
      this.dirty.set(c, set);
    }
  }
}
