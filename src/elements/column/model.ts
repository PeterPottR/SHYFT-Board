import { z } from "zod";
import { BoardElement, type StackLayout } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

export const ColumnContent = z.object({ title: z.string(), childIds: z.array(z.string()) });
export type ColumnContent = z.infer<typeof ColumnContent>;

export const COLUMN = { width: 300, header: 44, padding: 12, gap: 10, minHeight: 120 } as const;

/** Stack container: children are laid out top-to-bottom in `childIds` order, at the column's inner width. */
export class ColumnElement extends BoardElement<ColumnContent> {
  readonly type = "column";
  readonly label = "Column";
  readonly contentSchema = ColumnContent;
  readonly defaultSize = { w: COLUMN.width, h: COLUMN.minHeight };
  readonly capabilities = {
    resizable: false,
    aspectLocked: false,
    connectable: true,
    containsChildren: true,
    childLayout: "stack" as const,
    editableText: true,
  };
  defaultContent(): ColumnContent {
    return { title: "", childIds: [] };
  }
  toAIContext(el: ElementRecord<ColumnContent>) {
    return `Column "${el.content.title || "untitled"}" (${el.content.childIds.length} cards)`;
  }
  plainText(el: ElementRecord<ColumnContent>) {
    return el.content.title;
  }
  childOrder(el: ElementRecord<ColumnContent>) {
    return el.content.childIds;
  }
  withChildOrder(el: ElementRecord<ColumnContent>, childIds: string[]): ColumnContent {
    return { ...el.content, childIds };
  }
  layoutStack(el: ElementRecord<ColumnContent>, children: readonly ElementRecord[]): StackLayout {
    const byId = new Map(children.map((c) => [c.id, c]));
    const innerW = el.w - COLUMN.padding * 2;
    let y = el.y + COLUMN.header;
    const positions: StackLayout["positions"] = [];
    for (const id of el.content.childIds) {
      const c = byId.get(id);
      if (!c) continue;
      const h = c.h; // callers resize children to the inner width (keeping aspect where locked) before layout
      positions.push({ id, x: el.x + COLUMN.padding, y, w: innerW });
      y += h + COLUMN.gap;
    }
    const height = Math.max(COLUMN.minHeight, y - el.y - (positions.length ? COLUMN.gap : 0) + COLUMN.padding);
    return { height, positions };
  }
}
