import { z } from "zod";
import type { ColorTag } from "@/core/board/records";
import { elementRegistry } from "../registry";

/** Tasteful, muted tag colours that read well on the near-black canvas. */
export const TAG_COLORS: Record<Exclude<ColorTag, "none">, string> = {
  red: "#e5675e",
  orange: "#e8955a",
  yellow: "#e8c547",
  green: "#6cc28a",
  teal: "#4fbfb4",
  blue: "#6c9cf0",
  purple: "#a585ec",
  pink: "#e77fb3",
  gray: "#8b8b94",
};

/**
 * Text colours for notes, headings and checklists. The tag hues already clear 4.5:1 on both the card
 * (bg-elev-2, lowest: gray 5.3:1) and the canvas (bg), so no lightening is needed; colors.test.ts guards it.
 */
export const TEXT_COLORS: Record<Exclude<ColorTag, "none">, string> = TAG_COLORS;

/** CSS colour for an optional text colour; undefined keeps the default (white) text. */
export const textColorCss = (c: ColorTag | undefined) => (c && c !== "none" ? TEXT_COLORS[c] : undefined);

/** An element type supports text colour when its content schema declares `textColor` (notes, headings, checklists). */
export function supportsTextColor(type: string): boolean {
  const schema = elementRegistry.find(type)?.handler.contentSchema;
  return schema instanceof z.ZodObject && "textColor" in schema.shape;
}
