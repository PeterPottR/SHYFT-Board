import { cloudEnabled, supabase } from "@/data/cloud/client";

/** Bearer token for our server routes when cloud sync (and so login) is on. */
export async function authHeaders(): Promise<Record<string, string>> {
  if (!cloudEnabled) return {};
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
}

/**
 * Downloads an image from another site through our /api/image-proxy (most image CDNs, Pinterest included,
 * block cross-origin reads from the browser). Returns it as a File, ready for the normal image import.
 */
export async function fetchRemoteImage(url: string): Promise<File> {
  const res = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Image import failed (${res.status}): ${await res.text()}`);
  const blob = await res.blob();
  const last = new URL(url).pathname.split("/").pop() || "image";
  return new File([blob], decodeURIComponent(last), { type: blob.type });
}
