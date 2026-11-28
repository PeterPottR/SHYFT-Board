import { lookup } from "node:dns/promises";
import { createClient } from "@supabase/supabase-js";
import { isPublicAddress } from "@/integrations/remote-image/ssrf";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;

const fail = (status: number, message: string) => new Response(message, { status });

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) URLs");
  if (url.username || url.password) throw new Error("No credentials in URL");
  const addrs = await lookup(url.hostname, { all: true });
  if (!addrs.length || !addrs.every((a) => isPublicAddress(a.address))) throw new Error("Address not allowed");
  return url;
}

/** With cloud sync on, only signed-in users may use the proxy (it must not be an open relay). */
async function authorised(req: Request): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return true; // local-only mode: there are no accounts to check
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).auth.getUser(token);
  return !error && !!data.user;
}

/**
 * Fetches an image that a user dragged in from another site (Pinterest etc.), whose CDN does not allow
 * cross-origin reads from the browser. Guards: auth, http(s) only, public addresses only (re-checked on every
 * redirect), image content types only, size cap, timeout.
 * shortcut: DNS is checked before the request, not pinned for it (rebinding window); fine for a single-user tool.
 */
export async function GET(req: Request): Promise<Response> {
  if (!(await authorised(req))) return fail(401, "Sign in required");
  const raw = new URL(req.url).searchParams.get("url");
  if (!raw) return fail(400, "Missing url");

  let res: Response | null = null;
  try {
    let target = await assertPublicUrl(raw);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      res = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; SHYFT-Board image import)", accept: "image/*" },
      });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!location) break;
      target = await assertPublicUrl(new URL(location, target).toString());
      res = null;
    }
  } catch (err) {
    return fail(400, err instanceof Error ? err.message : "Bad url");
  }
  if (!res || !res.ok || !res.body) return fail(502, `Upstream ${res?.status ?? "error"}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/") || type.includes("svg")) return fail(415, "Not a raster image");
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "Image too large");

  // Stream with a hard cap, whatever content-length claimed.
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return fail(413, "Image too large");
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks as BlobPart[], { type }), {
    headers: { "content-type": type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
