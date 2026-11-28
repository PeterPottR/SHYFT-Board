import { openDB, type IDBPDatabase } from "idb";
import { customAlphabet } from "nanoid";

const assetId = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 16);
export const newAssetId = () => `ast_${assetId()}`;

/** Binary storage for images. IndexedDB today; Supabase Storage later behind the same interface. */
export interface AssetStore {
  put(blob: Blob): Promise<string>;
  get(id: string): Promise<Blob | null>;
  /** Cached object URL, or null if the asset is missing. */
  url(id: string): Promise<string | null>;
  delete(id: string): Promise<void>;
}

export class IndexedDbAssetStore implements AssetStore {
  private dbPromise: Promise<IDBPDatabase> | null = null;
  private readonly urls = new Map<string, Promise<string | null>>();

  constructor(private readonly dbName = "shyft-board-assets") {}

  private db() {
    this.dbPromise ??= openDB(this.dbName, 1, { upgrade: (db) => void db.createObjectStore("blobs") });
    return this.dbPromise;
  }

  async put(blob: Blob): Promise<string> {
    const id = newAssetId();
    await (await this.db()).put("blobs", blob, id);
    return id;
  }

  async get(id: string): Promise<Blob | null> {
    return ((await (await this.db()).get("blobs", id)) as Blob | undefined) ?? null;
  }

  url(id: string): Promise<string | null> {
    let p = this.urls.get(id);
    if (!p) {
      p = this.get(id).then((b) => (b ? URL.createObjectURL(b) : null));
      this.urls.set(id, p);
    }
    return p;
  }

  async delete(id: string): Promise<void> {
    await (await this.db()).delete("blobs", id);
    const url = await this.urls.get(id);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(id);
  }
}

export interface ImportedImage {
  assetId: string;
  thumbId: string;
  naturalW: number;
  naturalH: number;
  color: string;
  name: string;
}

/** Stores an image file plus a ~480px WebP thumbnail and its average colour (for progressive loading). */
export async function importImageFile(store: AssetStore, file: Blob, name = ""): Promise<ImportedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    let r = 0,
      g = 0,
      b = 0;
    const step = Math.max(4, Math.floor(px.length / 4 / 400) * 4);
    let n = 0;
    for (let i = 0; i < px.length; i += step) {
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
      n++;
    }
    const thumb = await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
    const [assetIdValue, thumbId] = await Promise.all([store.put(file), store.put(thumb)]);
    const hex = (v: number) =>
      Math.round(v / n)
        .toString(16)
        .padStart(2, "0");
    return {
      assetId: assetIdValue,
      thumbId,
      naturalW: bitmap.width,
      naturalH: bitmap.height,
      color: `#${hex(r)}${hex(g)}${hex(b)}`,
      name,
    };
  } finally {
    bitmap.close();
  }
}
