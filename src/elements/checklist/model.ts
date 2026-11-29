import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import { ColorTag, type ElementRecord } from "@/core/board/records";

/** One item per line of `text`; `done[i]` is the tick state of line i (kept by position when lines change). */
export const ChecklistContent = z.object({
  text: z.string(),
  done: z.array(z.boolean()),
  textColor: ColorTag.optional(),
});
export type ChecklistContent = z.infer<typeof ChecklistContent>;

export const checklistItems = (c: ChecklistContent) =>
  c.text
    .split("\n")
    .map((text, i) => ({ text, done: c.done[i] ?? false }))
    .filter((it) => it.text.trim());

export class ChecklistElement extends BoardElement<ChecklistContent> {
  readonly type = "checklist";
  readonly label = "Checklist";
  readonly contentSchema = ChecklistContent;
  readonly defaultSize = { w: 260, h: 150 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): ChecklistContent {
    return { text: "", done: [] };
  }
  toAIContext(el: ElementRecord<ChecklistContent>) {
    const items = checklistItems(el.content);
    return items.length
      ? `Checklist:\n${items.map((it) => `[${it.done ? "x" : " "}] ${it.text}`).join("\n")}`
      : "Checklist: (empty)";
  }
  plainText(el: ElementRecord<ChecklistContent>) {
    return el.content.text;
  }
}
