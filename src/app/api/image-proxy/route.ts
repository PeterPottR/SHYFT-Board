import { authorised, fail, fetchPublic, readCapped } from "@/integrations/remote-fetch/server";

const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Fetches an image that a user dragged in from another site (Pinterest etc.), whose CDN does not allow
 * cross-origin reads from the browser. Guards: auth, http(s) only, public addresses only (re-checked on every
 * redirect), image content types only, size cap, timeout.
 */
export async function GET(req: Request): Promise<Response> {
  if (!(await authorised(req))) return fail(401, "Sign in required");
  const raw = new URL(req.url).searchParams.get("url");
  if (!raw) return fail(400, "Missing url");

  let res: Response;
  try {
    ({ res } = await fetchPublic(raw, {
      accept: "image/*",
      timeoutMs: 10_000,
      userAgent: "Mozilla/5.0 (compatible; SHYFT-Board image import)",
    }));
  } catch (err) {
    return fail(400, err instanceof Error ? err.message : "Bad url");
  }
  if (!res.ok || !res.body) return fail(502, `Upstream ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/") || type.includes("svg")) return fail(415, "Not a raster image");
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "Image too large");

  const { chunks, overflow } = await readCapped(res, MAX_BYTES);
  if (overflow) return fail(413, "Image too large");
  return new Response(new Blob(chunks as BlobPart[], { type }), {
    headers: { "content-type": type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
