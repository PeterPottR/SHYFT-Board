import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import { ColorTag, type ElementRecord } from "@/core/board/records";

export const HeadingContent = z.object({
  text: z.string(),
  level: z.union([z.literal(1), z.literal(2)]),
  textColor: ColorTag.optional(),
});
export type HeadingContent = z.infer<typeof HeadingContent>;

export class HeadingElement extends BoardElement<HeadingContent> {
  readonly type = "heading";
  readonly label = "Heading";
  readonly contentSchema = HeadingContent;
  readonly defaultSize = { w: 420, h: 64 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: false,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): HeadingContent {
    return { text: "", level: 1 };
  }
  toAIContext(el: ElementRecord<HeadingContent>) {
    return `${el.content.level === 1 ? "#" : "##"} ${el.content.text}`;
  }
  plainText(el: ElementRecord<HeadingContent>) {
    return el.content.text;
  }
}
