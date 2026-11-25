import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

export const NoteContent = z.object({
  /** Plain text with line breaks. TODO(phase-3): TipTap rich text (bold, lists, checklists). */
  text: z.string(),
});
export type NoteContent = z.infer<typeof NoteContent>;

export class NoteElement extends BoardElement<NoteContent> {
  readonly type = "note";
  readonly label = "Note";
  readonly contentSchema = NoteContent;
  readonly defaultSize = { w: 240, h: 140 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): NoteContent {
    return { text: "" };
  }
  toAIContext(el: ElementRecord<NoteContent>) {
    return `Note: ${el.content.text.trim() || "(empty)"}`;
  }
  plainText(el: ElementRecord<NoteContent>) {
    return el.content.text;
  }
}
