import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";

export const SectionContent = z.object({ title: z.string() });
export type SectionContent = z.infer<typeof SectionContent>;

export const SECTION_HEADER = 40;

/** Free container: a coloured frame that groups (and moves) whatever sits inside it. */
export class SectionElement extends BoardElement<SectionContent> {
  readonly type = "section";
  readonly label = "Section";
  readonly contentSchema = SectionContent;
  readonly defaultSize = { w: 900, h: 600 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: true,
    childLayout: "free" as const,
    headerHeight: SECTION_HEADER,
    editableText: true,
  };
  defaultContent(): SectionContent {
    return { title: "Section" };
  }
  toAIContext(el: ElementRecord<SectionContent>) {
    return `Section "${el.content.title}"`;
  }
  plainText(el: ElementRecord<SectionContent>) {
    return el.content.title;
  }
}
