import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #rrggbb");

export const ColourScriptContent = z.object({
  title: z.string().default("Colour script"),
  tiles: z.array(z.object({ id: z.string(), label: z.string().default(""), colors: z.array(hex).min(1).max(5) })).default([]),
});
export type ColourScriptContent = z.infer<typeof ColourScriptContent>;

export class ColourScriptElement extends BoardElement<ColourScriptContent> {
  readonly type = "colour-script";
  readonly label = "Colour script";
  readonly contentSchema = ColourScriptContent;
  readonly defaultSize = { w: 720, h: 180 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true, // double-click: rename, relabel, reorder
  };
  defaultContent(): ColourScriptContent {
    return { title: "Colour script", tiles: [] };
  }
  toAIContext(el: ElementRecord<ColourScriptContent>) {
    const t = el.content.tiles;
    return `Colour script "${el.content.title}": ${
      t.length ? t.map((x, i) => `${x.label || `Scene ${i + 1}`} ${x.colors.join(" ")}`).join(" | ") : "(empty)"
    }`;
  }
  plainText(el: ElementRecord<ColourScriptContent>) {
    return [el.content.title, ...el.content.tiles.map((t) => t.label)].filter(Boolean).join(" ");
  }
}
