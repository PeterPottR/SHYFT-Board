import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

export const ImageContent = z.object({
  /** Asset id of the original in the AssetStore. */
  assetId: z.string(),
  /** Small progressive thumbnail (≈480px). */
  thumbId: z.string().nullable(),
  naturalW: z.number().positive(),
  naturalH: z.number().positive(),
  /** Average colour, painted before any pixels load. */
  color: z.string(),
  name: z.string(),
  /** Vision caption cache (phase 5); recaptioned only when `captionOf` no longer matches `assetId`. */
  caption: z.string().nullable(),
  captionOf: z.string().nullable(),
});
export type ImageContent = z.infer<typeof ImageContent>;

export class ImageElement extends BoardElement<ImageContent> {
  readonly type = "image";
  readonly label = "Image";
  readonly contentSchema = ImageContent;
  readonly defaultSize = { w: 320, h: 213 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: true,
    connectable: true,
    containsChildren: false,
    editableText: false,
  };
  defaultContent(): ImageContent {
    return {
      assetId: "missing",
      thumbId: null,
      naturalW: 3,
      naturalH: 2,
      color: "#222",
      name: "",
      caption: null,
      captionOf: null,
    };
  }
  toAIContext(el: ElementRecord<ImageContent>) {
    const c = el.content;
    return `Image "${c.name || "untitled"}"${c.caption ? `: ${c.caption}` : " (not captioned yet)"}`;
  }
  plainText(el: ElementRecord<ImageContent>) {
    return [el.content.name, el.content.caption].filter(Boolean).join(" ");
  }
}
