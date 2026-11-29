import { create } from "zustand";
import type { AssetStore } from "../assets";
import { getWorkspace } from "@/state/workspace";
import { supabase } from "./client";
import { assetIdsIn, snapshotFor } from "./share-snapshot";

const BUCKET = "board-shares";

/** Public read URL of a share folder (bucket is public; the unguessable token is the only key). */
export function shareBase(token: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/${BUCKET}/${token}`;
}
export const shareLink = (token: string) => `${window.location.origin}/s/${token}`;

/** Publish status for the share panel (not persisted). */
export const useShareStatus = create<{ state: "idle" | "publishing" | "live" | "error"; at: number | null }>(() => ({
  state: "idle",
  at: null,
}));

let running: Promise<void> | null = null;
let again = false;

/**
 * Writes the project's current snapshot (board.json) and any images it uses that are not uploaded yet.
 * Calls while a publish runs are folded into one follow-up run.
 */
export function publishShare(projectId: string, token: string): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    useShareStatus.setState({ state: "publishing" });
    try {
      do {
        again = false;
        await publishOnce(projectId, token);
      } while (again);
      useShareStatus.setState({ state: "live", at: Date.now() });
    } catch (err) {
      console.error("Share publish failed", err);
      useShareStatus.setState({ state: "error" });
      throw err;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function publishOnce(projectId: string, token: string): Promise<void> {
  const db = supabase();
  const { bus, assets } = getWorkspace();
  const snap = snapshotFor(bus.state, projectId);
  const { error: rowErr } = await db
    .from("board_shares")
    .upsert({ token, project_id: projectId, updated_at: new Date().toISOString() }, { onConflict: "token" });
  if (rowErr) throw rowErr;

  const { data: existing, error: listErr } = await db.storage.from(BUCKET).list(`${token}/assets`, { limit: 1000 });
  if (listErr) throw listErr;
  const have = new Set(existing.map((o) => o.name));
  for (const id of assetIdsIn(snap)) {
    if (have.has(id)) continue;
    const blob = await assets.get(id);
    if (!blob) continue; // missing locally: the viewer shows the card's colour placeholder
    const { error } = await db.storage
      .from(BUCKET)
      .upload(`${token}/assets/${id}`, blob, { upsert: true, contentType: blob.type || "image/jpeg", cacheControl: "31536000" });
    if (error) throw error;
  }
  const json = new Blob([JSON.stringify(snap)], { type: "application/json" });
  const { error } = await db.storage.from(BUCKET).upload(`${token}/board.json`, json, { upsert: true, cacheControl: "10" });
  if (error) throw error;
}

/** Deletes the published files and the share row; the link stops working. */
export async function stopShare(token: string): Promise<void> {
  const db = supabase();
  const { data: files } = await db.storage.from(BUCKET).list(`${token}/assets`, { limit: 1000 });
  const paths = [`${token}/board.json`, ...(files ?? []).map((f) => `${token}/assets/${f.name}`)];
  const { error } = await db.storage.from(BUCKET).remove(paths);
  if (error) throw error;
  await db.from("board_shares").delete().eq("token", token);
  useShareStatus.setState({ state: "idle", at: null });
}

/** Read-only asset store for viewers: images come from the share's public folder. */
export class PublicAssetStore implements AssetStore {
  constructor(private readonly base: string) {}
  async put(): Promise<string> {
    throw new Error("View-only board");
  }
  async get(id: string): Promise<Blob | null> {
    const res = await fetch(this.urlFor(id));
    return res.ok ? res.blob() : null;
  }
  async url(id: string): Promise<string | null> {
    return this.urlFor(id);
  }
  async delete(): Promise<void> {
    throw new Error("View-only board");
  }
  private urlFor(id: string) {
    return `${this.base}/assets/${encodeURIComponent(id)}`;
  }
}
