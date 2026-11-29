import { IndexedDbAssetStore } from "../assets";
import { DirtyTracker } from "../changes";
import { IndexedDbRepository } from "../indexeddb-repository";
import type { ProjectRepository, ProjectSummary } from "../repository";
import type { SupabaseAssetStore } from "./supabase-assets";

/** Projects saved in this browser's IndexedDB that the cloud does not have yet. */
export async function localOnlyProjects(cloudIds: ReadonlySet<string>): Promise<ProjectSummary[]> {
  const local = await new IndexedDbRepository().listProjects().catch(() => []);
  return local.filter((p) => !cloudIds.has(p.id));
}

/** Copies local projects (records + image blobs, same ids) to the cloud. The local copy is left untouched. */
export async function uploadLocalProjects(
  ids: readonly string[],
  cloud: { repo: ProjectRepository; assets: SupabaseAssetStore },
  onProgress: (done: number) => void,
): Promise<void> {
  const local = new IndexedDbRepository();
  const localAssets = new IndexedDbAssetStore();
  for (const [i, id] of ids.entries()) {
    const snap = await local.loadProject(id);
    if (!snap) continue;
    // Blobs first, so other devices never see an image card whose file is not uploaded yet.
    const bg = snap.projects[id]?.background;
    const assetIds: (string | null)[] = bg ? [bg.assetId, bg.thumbId] : [];
    for (const el of Object.values(snap.elements)) {
      if (el.type !== "image") continue;
      const c = el.content as { assetId?: string; thumbId?: string | null };
      assetIds.push(c.assetId ?? null, c.thumbId ?? null);
    }
    for (const assetId of assetIds) {
      const blob = assetId ? await localAssets.get(assetId) : null;
      if (assetId && blob) await cloud.assets.putWithId(assetId, blob);
    }
    const tracker = new DirtyTracker();
    tracker.addAll(snap);
    await cloud.repo.saveChanges(tracker.drain(snap));
    onProgress(i + 1);
  }
}
