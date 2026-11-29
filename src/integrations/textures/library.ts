import { REMOTE_TEXTURES } from "./catalog";

/**
 * Remote mood textures for project backgrounds. Thumbs are shown as plain <img> (display needs no CORS);
 * picking one downloads `fullUrl` through /api/image-proxy into the asset store, so it syncs and works offline.
 */
export interface TextureItem {
  id: string;
  /** Tab it is grouped under, e.g. "nature". */
  category: string;
  label: string;
  thumbUrl: string;
  fullUrl: string;
}

export const TEXTURE_LIBRARY: TextureItem[] = REMOTE_TEXTURES;

/** Tab labels; unknown categories fall back to the raw id. Order here is the tab order after Studio. */
export const CATEGORY_LABELS: Record<string, string> = {
  "my-textures": "My board",
  nature: "Nature",
  architecture: "Architecture",
  sport: "Sport",
  abstract: "Abstract",
  materials: "Materials",
};
