import type { SupabaseClient } from "@supabase/supabase-js";
import { newAssetId, type AssetStore } from "../assets";

const BUCKET = "board-assets";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Images in a private Supabase Storage bucket, one folder per user (enforced by storage RLS). */
export class SupabaseAssetStore implements AssetStore {
  private readonly urls = new Map<string, Promise<string | null>>();
  private collaborators: Promise<string[]> | null = null;

  constructor(private readonly db: SupabaseClient) {}

  private async path(id: string): Promise<string> {
    const { data } = await this.db.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) throw new Error("Not signed in");
    return `${uid}/${id}`;
  }

  async put(blob: Blob): Promise<string> {
    const id = newAssetId();
    await this.putWithId(id, blob);
    return id;
  }

  /** Upload under a known id (moving local projects to the cloud keeps their asset ids). */
  async putWithId(id: string, blob: Blob): Promise<void> {
    const { error } = await this.db.storage
      .from(BUCKET)
      .upload(await this.path(id), blob, { upsert: true, contentType: blob.type || "application/octet-stream" });
    if (error) throw error;
  }

  async get(id: string): Promise<Blob | null> {
    const own = await this.db.storage.from(BUCKET).download(await this.path(id));
    if (!own.error) return own.data;
    // Shared projects: an image lives in the folder of whoever uploaded it (owner or another editor).
    this.collaborators ??= Promise.resolve(this.db.rpc("collaborator_ids")).then(({ data, error }) =>
      error || !Array.isArray(data)
        ? []
        : data
            // setof uuid arrives as plain values; tolerate the object form ({ collaborator_ids: uuid }) too.
            .map((v: unknown) => (typeof v === "string" ? v : (v as { collaborator_ids?: unknown })?.collaborator_ids))
            .filter((v): v is string => typeof v === "string" && UUID.test(v)),
    );
    const folders = await this.collaborators;
    for (const uid of folders) {
      const r = await this.db.storage.from(BUCKET).download(`${uid}/${id}`);
      if (!r.error) return r.data;
    }
    this.collaborators = null; // someone may have shared a project since: ask again next time
    return null;
  }

  url(id: string): Promise<string | null> {
    let p = this.urls.get(id);
    if (!p) {
      p = this.get(id).then((b) => (b ? URL.createObjectURL(b) : null));
      // Retry later if missing: another device's upload may still be in flight.
      void p.then((u) => u ?? this.urls.delete(id));
      this.urls.set(id, p);
    }
    return p;
  }

  async delete(id: string): Promise<void> {
    await this.db.storage.from(BUCKET).remove([await this.path(id)]);
    const url = await this.urls.get(id);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(id);
  }
}
