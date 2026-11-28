/** What a browser drag or paste carries, by MIME type (subset of DataTransfer, so it is testable). */
export interface TransferData {
  getData(type: string): string;
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i;

/** Largest candidate in a srcset ("url 236w, url 474w" or "url 1x, url 2x"). */
function largestFromSrcset(srcset: string): string | null {
  let best: { url: string; size: number } | null = null;
  for (const part of srcset.split(",")) {
    const [url, descriptor = "1x"] = part.trim().split(/\s+/);
    if (!url) continue;
    const size = parseFloat(descriptor) * (descriptor.endsWith("x") ? 1000 : 1);
    if (!best || size > best.size) best = { url, size };
  }
  return best?.url ?? null;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

/**
 * The image URL inside a drag/paste from another web page (Pinterest, Google Images, Behance…).
 * Order: <img> in text/html (largest srcset candidate), then text/uri-list, then plain text, if it looks like an image.
 */
export function imageUrlFromTransfer(dt: TransferData): string | null {
  const html = dt.getData("text/html");
  const img = html.match(/<img\b[^>]*>/i)?.[0];
  if (img) {
    const srcset = img.match(/\bsrcset\s*=\s*["']([^"']+)["']/i)?.[1];
    const src = img.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    const url = (srcset && largestFromSrcset(decode(srcset))) || (src && decode(src));
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  const uri = dt
    .getData("text/uri-list")
    .split(/\r?\n/)
    .find((l) => l && !l.startsWith("#"));
  if (uri && /^https?:\/\//i.test(uri) && (IMAGE_EXT.test(uri) || !html)) return uri.trim();
  const text = dt.getData("text/plain").trim();
  if (/^https?:\/\/\S+$/i.test(text) && IMAGE_EXT.test(text)) return text;
  return null;
}
