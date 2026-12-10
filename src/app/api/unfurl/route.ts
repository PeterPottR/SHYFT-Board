import { z } from "zod";
import { parseHtmlMeta, parseVideoUrl, type UnfurlResult } from "@/elements/link/parse";
import { authorised, fail, fetchPublic, readCapped } from "@/integrations/remote-fetch/server";

const MAX_HTML_BYTES = 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; SHYFT-Board link preview)";

const OEmbed = z.object({
  title: z.string().optional(),
  author_name: z.string().optional(),
  provider_name: z.string().optional(),
  thumbnail_url: z.string().optional(),
});

const httpsOrNull = (s: string | undefined) => (s && /^https:\/\//i.test(s) ? s : null);

/** Official oEmbed endpoints: fixed hosts, so no SSRF guard needed beyond the url being a parsed video link. */
async function videoMeta(url: string, kind: "youtube" | "vimeo", embedId: string): Promise<UnfurlResult> {
  const endpoint =
    kind === "youtube"
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${embedId}`)}`
      : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(8_000), headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`oEmbed ${res.status}`);
  const o = OEmbed.parse(await res.json());
  return {
    title: o.title ?? "",
    description: o.author_name ?? "",
    siteName: o.provider_name ?? (kind === "youtube" ? "YouTube" : "Vimeo"),
    thumbUrl: kind === "youtube" ? `https://i.ytimg.com/vi/${embedId}/hqdefault.jpg` : httpsOrNull(o.thumbnail_url),
    kind,
    embedId,
  };
}

async function webMeta(url: string): Promise<UnfurlResult> {
  const { res, url: finalUrl } = await fetchPublic(url, {
    accept: "text/html,application/xhtml+xml",
    timeoutMs: 8_000,
    userAgent: UA,
  });
  if (!res.ok) throw new Error(`Upstream ${res.status}`);
  if (!/html/i.test(res.headers.get("content-type") ?? "")) throw new Error("Not an HTML page");
  // The <head> is at the top, so a page over the cap is read up to the cap, not rejected.
  const { chunks } = await readCapped(res, MAX_HTML_BYTES);
  // shortcut: decodes as UTF-8 regardless of the declared charset; upgrade if legacy-encoded sites matter.
  const html = new TextDecoder().decode(Buffer.concat(chunks));
  return { ...parseHtmlMeta(html, finalUrl.toString()), kind: "web", embedId: null };
}

/** Instagram serves og tags only sometimes (often a login wall): use them when present, never fail the card. */
async function instagramMeta(url: string, embedId: string): Promise<UnfurlResult> {
  const meta = await webMeta(`https://www.instagram.com/${embedId}/`).catch(() => null);
  return {
    title: meta?.title ?? "",
    description: meta?.description ?? "",
    siteName: "Instagram",
    thumbUrl: meta?.thumbUrl ?? null,
    kind: "instagram",
    embedId,
  };
}

/** Link card metadata: title, description, site name and thumbnail for a pasted URL. */
export async function GET(req: Request): Promise<Response> {
  if (!(await authorised(req))) return fail(401, "Sign in required");
  const raw = new URL(req.url).searchParams.get("url");
  if (!raw || !/^https?:\/\//i.test(raw)) return fail(400, "Missing or invalid url");
  const { kind, embedId } = parseVideoUrl(raw);
  try {
    const meta =
      !embedId || kind === "web"
        ? await webMeta(raw)
        : kind === "instagram"
          ? await instagramMeta(raw, embedId)
          : await videoMeta(raw, kind, embedId);
    return Response.json(meta, { headers: { "cache-control": "private, max-age=3600" } });
  } catch (err) {
    return fail(502, err instanceof Error ? err.message : "Unfurl failed");
  }
}
