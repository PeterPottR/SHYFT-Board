import { COLLECTIONS, emptyDocState, type DocState } from "@/core/state";
import { applyRemoteRows, type RemoteRow } from "./remote";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Unguessable share id (24 chars ≈ 140 bits): the link is the only key to the snapshot. */
export function newShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Everything a viewer needs for one project, nothing else from the workspace. */
export function snapshotFor(state: DocState, projectId: string): DocState {
  const snap = emptyDocState();
  for (const c of COLLECTIONS) {
    const target = snap[c] as Record<string, unknown>;
    for (const r of Object.values(state[c]) as { id: string; projectId?: string | null }[]) {
      if (c === "projects" ? r.id === projectId : r.projectId === projectId) target[r.id] = r;
    }
  }
  return snap;
}

/** Image and background blobs the snapshot references (they are copied next to it). */
export function assetIdsIn(snap: DocState): string[] {
  const ids = new Set<string>();
  for (const el of Object.values(snap.elements)) {
    if (el.type !== "image") continue;
    const c = el.content as { assetId?: string; thumbId?: string | null };
    if (c.assetId) ids.add(c.assetId);
    if (c.thumbId) ids.add(c.thumbId);
  }
  for (const p of Object.values(snap.projects)) {
    if (p.background?.assetId) ids.add(p.background.assetId);
    if (p.background?.thumbId) ids.add(p.background.thumbId);
  }
  return [...ids];
}

/**
 * Validates a downloaded snapshot (untrusted JSON from a public URL) record by record with the same schemas as
 * synced rows; malformed records are dropped, never half-applied. Returns null if no project survives.
 */
export function parseSnapshot(json: unknown): DocState | null {
  if (!json || typeof json !== "object") return null;
  const rows: RemoteRow[] = [];
  for (const c of COLLECTIONS) {
    const records = (json as Record<string, unknown>)[c];
    if (!records || typeof records !== "object") continue;
    for (const [id, data] of Object.entries(records as Record<string, unknown>))
      rows.push({ collection: c, id, data, deleted: false });
  }
  const snap = emptyDocState();
  applyRemoteRows(snap, rows);
  return Object.keys(snap.projects).length === 1 ? snap : null;
}
