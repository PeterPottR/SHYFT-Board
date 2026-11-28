import { cloudEnabled, supabase } from "@/data/cloud/client";

/**
 * Downloads an image from another site through our /api/image-proxy (most image CDNs, Pinterest included,
 * block cross-origin reads from the browser). Returns it as a File, ready for the normal image import.
 */
export async function fetchRemoteImage(url: string): Promise<File> {
  const headers: Record<string, string> = {};
  if (cloudEnabled) {
    const token = (await supabase().auth.getSession()).data.session?.access_token;
    if (token) headers.authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`, { headers });
  if (!res.ok) throw new Error(`Image import failed (${res.status}): ${await res.text()}`);
  const blob = await res.blob();
  const last = new URL(url).pathname.split("/").pop() || "image";
  return new File([blob], decodeURIComponent(last), { type: blob.type });
}
