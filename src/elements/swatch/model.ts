import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

export const SwatchContent = z.object({
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #rrggbb"),
  name: z.string(),
});
export type SwatchContent = z.infer<typeof SwatchContent>;

/** Label colour that stays readable on `hex`: near-black on light colours, white on dark ones. */
export function contrastLabel(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  // 0.179 is where black and white text have equal WCAG contrast.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#141212" : "#ffffff";
}

export class SwatchElement extends BoardElement<SwatchContent> {
  readonly type = "swatch";
  readonly label = "Swatch";
  readonly contentSchema = SwatchContent;
  readonly defaultSize = { w: 140, h: 170 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): SwatchContent {
    return { hex: "#a6051a", name: "" };
  }
  toAIContext(el: ElementRecord<SwatchContent>) {
    return `Colour swatch: ${el.content.hex.toUpperCase()}${el.content.name ? ` ${el.content.name}` : ""}`;
  }
  plainText(el: ElementRecord<SwatchContent>) {
    return [el.content.hex.toUpperCase(), el.content.name].filter(Boolean).join(" ");
  }
}
