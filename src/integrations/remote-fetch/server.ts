import { lookup } from "node:dns/promises";
import { createClient } from "@supabase/supabase-js";
import { isPublicAddress } from "@/integrations/remote-image/ssrf";

/** Server-side fetch of user-supplied URLs (image proxy, link unfurl): auth gate + SSRF guard. */

const MAX_REDIRECTS = 3;

export const fail = (status: number, message: string) => new Response(message, { status });

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) URLs");
  if (url.username || url.password) throw new Error("No credentials in URL");
  const addrs = await lookup(url.hostname, { all: true });
  if (!addrs.length || !addrs.every((a) => isPublicAddress(a.address))) throw new Error("Address not allowed");
  return url;
}

/** With cloud sync on, only signed-in users may use these routes (they must not be an open relay). */
export async function authorised(req: Request): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return true; // local-only mode: there are no accounts to check
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).auth.getUser(token);
  return !error && !!data.user;
}

/**
 * GET a public http(s) URL, following redirects by hand so every hop is re-checked against private ranges.
 * Throws on a bad / private URL; returns the final response (caller checks status and type).
 * shortcut: DNS is checked before the request, not pinned for it (rebinding window); fine for a single-user tool.
 */
export async function fetchPublic(
  raw: string,
  opts: { accept: string; timeoutMs: number; userAgent: string },
): Promise<{ res: Response; url: URL }> {
  let target = await assertPublicUrl(raw);
  const signal = AbortSignal.timeout(opts.timeoutMs);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(target, {
      redirect: "manual",
      signal,
      headers: { "user-agent": opts.userAgent, accept: opts.accept },
    });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) return { res, url: target };
    target = await assertPublicUrl(new URL(location, target).toString());
  }
  throw new Error("Too many redirects");
}

/** Reads a body up to a hard byte cap, whatever content-length claimed; `overflow` when it stopped at the cap. */
export async function readCapped(res: Response, maxBytes: number): Promise<{ chunks: Uint8Array[]; overflow: boolean }> {
  const chunks: Uint8Array[] = [];
  if (!res.body) return { chunks, overflow: false };
  const reader = res.body.getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { chunks, overflow: false };
    if (size + value.byteLength > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - size));
      await reader.cancel();
      return { chunks, overflow: true };
    }
    size += value.byteLength;
    chunks.push(value);
  }
}
