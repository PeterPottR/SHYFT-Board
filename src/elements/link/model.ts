import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { parseVideoUrl } from "./parse";

export const LinkContent = z.object({
  url: z.string(),
  kind: z.enum(["youtube", "vimeo", "instagram", "web"]),
  embedId: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  siteName: z.string(),
  thumbUrl: z.string().nullable(),
  /** The url the metadata above belongs to; refetched when it no longer matches `url`. */
  fetchedFor: z.string(),
});
export type LinkContent = z.infer<typeof LinkContent>;

export const VIDEO_LINK_SIZE = { w: 360, h: 247 };
export const WEB_LINK_SIZE = { w: 300, h: 260 };
/** Portrait: Instagram's embed shows the post with its header and caption. */
export const INSTAGRAM_LINK_SIZE = { w: 320, h: 540 };

/** Card size for a link kind. */
export const linkSize = (kind: string) =>
  kind === "web" ? WEB_LINK_SIZE : kind === "instagram" ? INSTAGRAM_LINK_SIZE : VIDEO_LINK_SIZE;

/** createElementAt init for a pasted / dropped URL: kind known up front, card sized for video or web. */
export function linkInit(url: string) {
  const video = parseVideoUrl(url);
  return { content: { url: url.trim(), ...video }, ...linkSize(video.kind) };
}

export class LinkElement extends BoardElement<LinkContent> {
  readonly type = "link";
  readonly label = "Link";
  readonly contentSchema = LinkContent;
  readonly defaultSize = WEB_LINK_SIZE;
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): LinkContent {
    return { url: "", kind: "web", embedId: null, title: "", description: "", siteName: "", thumbUrl: null, fetchedFor: "" };
  }
  toAIContext(el: ElementRecord<LinkContent>) {
    const c = el.content;
    const kind = parseVideoUrl(c.url).kind; // stored kind lags behind a just-edited url
    if (kind === "web") return `Link: ${c.title || "(untitled)"} — ${c.url}`;
    if (kind === "instagram") return `Instagram post: ${c.title || "(untitled)"} ${c.url}`;
    return `Video (${kind === "youtube" ? "YouTube" : "Vimeo"}): ${c.title || "(untitled)"} ${c.url}`;
  }
  plainText(el: ElementRecord<LinkContent>) {
    return [el.content.title, el.content.description, el.content.url].filter(Boolean).join(" ");
  }
}
