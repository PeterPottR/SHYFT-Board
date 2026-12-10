/** Pure link helpers (shared by the link card and the /api/unfurl route). */
import { z } from "zod";

export type LinkKind = "youtube" | "vimeo" | "instagram" | "web";

const YT_ID = /^[\w-]{11}$/;
const IG_CODE = /^[\w-]{5,40}$/;
/** Instagram post types that have an official /embed page. */
const IG_TYPES: Record<string, string> = { p: "p", reel: "reel", reels: "reel", tv: "tv" };

/** Which player a URL belongs to, and the id to embed. Anything unrecognised is a plain web link. */
export function parseVideoUrl(raw: string): { kind: LinkKind; embedId: string | null } {
  const web = { kind: "web" as const, embedId: null };
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return web;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return web;
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    const id =
      parts[0] === "watch" ? u.searchParams.get("v") : ["shorts", "embed", "live", "v"].includes(parts[0]) ? parts[1] : null;
    return id && YT_ID.test(id) ? { kind: "youtube", embedId: id } : web;
  }
  if (host === "youtu.be") return parts[0] && YT_ID.test(parts[0]) ? { kind: "youtube", embedId: parts[0] } : web;

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    // vimeo.com/ID, vimeo.com/channels/x/ID, vimeo.com/groups/x/videos/ID, player.vimeo.com/video/ID: the last numeric segment.
    const id = [...parts].reverse().find((p) => /^\d{6,}$/.test(p));
    return id ? { kind: "vimeo", embedId: id } : web;
  }

  if (host === "instagram.com" || host === "instagr.am") {
    // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, also /USERNAME/p/CODE. embedId = "<type>/<code>".
    const i = parts.findIndex((p) => Object.hasOwn(IG_TYPES, p));
    const code = i >= 0 ? parts[i + 1] : undefined;
    return code && IG_CODE.test(code) ? { kind: "instagram", embedId: `${IG_TYPES[parts[i]]}/${code}` } : web;
  }
  return web;
}

export function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
}

export interface PageMeta {
  title: string;
  description: string;
  siteName: string;
  thumbUrl: string | null;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const clean = (s: string | undefined, max: number) =>
  decodeEntities(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** og:* / twitter:* / <title> from a page's HTML. Relative images become absolute; only https images are kept. */
export function parseHtmlMeta(html: string, pageUrl: string): PageMeta {
  const meta: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
    const key = attr("property") ?? attr("name");
    const content = attr("content");
    const k = (key?.[1] ?? key?.[2])?.toLowerCase();
    if (k && content && !(k in meta)) meta[k] = content[1] ?? content[2] ?? "";
  }
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  let thumbUrl: string | null = null;
  const image = meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"] ?? meta["twitter:image:src"];
  if (image) {
    try {
      const abs = new URL(decodeEntities(image.trim()), pageUrl);
      if (abs.protocol === "https:") thumbUrl = abs.toString();
    } catch {
      // unusable image url: no thumbnail
    }
  }
  return {
    title: clean(meta["og:title"] ?? meta["twitter:title"] ?? titleTag, 300),
    description: clean(meta["og:description"] ?? meta["twitter:description"] ?? meta["description"], 600),
    siteName: clean(meta["og:site_name"], 100) || hostOf(pageUrl),
    thumbUrl,
  };
}

/** What /api/unfurl returns (validated again on the client: it is a trust boundary). */
export const UnfurlResult = z.object({
  title: z.string(),
  description: z.string(),
  siteName: z.string(),
  thumbUrl: z.string().nullable(),
  kind: z.enum(["youtube", "vimeo", "instagram", "web"]),
  embedId: z.string().nullable(),
});
export type UnfurlResult = z.infer<typeof UnfurlResult>;
