import { z } from "zod";
import { BoardElement, type AIContextHelpers } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { coverage, fmtRuntime, fmtSec, fromBeatContent, sectionRanges } from "./timing";

export const TimelineSection = z.object({ id: z.string(), label: z.string(), sec: z.number().min(0.5).max(36000) });
export type TimelineSection = z.infer<typeof TimelineSection>;

/** A board card (image, shot frame, note…) placed on the picture track. Times in seconds. */
export const TimelineClip = z.object({
  id: z.string(),
  elementId: z.string(),
  start: z.number().min(0),
  len: z.number().positive(),
});
export type TimelineClip = z.infer<typeof TimelineClip>;

/** Free text on the idea track under the picture: music cues, sound, VO, anything to brainstorm against the cut. */
export const TimelineNote = z.object({
  id: z.string(),
  text: z.string(),
  start: z.number().min(0),
  len: z.number().positive(),
});
export type TimelineNote = z.infer<typeof TimelineNote>;

const DEFAULT_SECTIONS: TimelineSection[] = [
  { id: "s1", label: "Hook", sec: 5 },
  { id: "s2", label: "Setup", sec: 15 },
  { id: "s3", label: "Build", sec: 20 },
  { id: "s4", label: "Payoff", sec: 15 },
  { id: "s5", label: "End card", sec: 5 },
];

/** The edit at a glance: story beats as sections, cards as clips, a free idea track below. */
export const TimelineContent = z.preprocess(
  fromBeatContent,
  z.object({
    title: z.string().default("Edit"),
    sections: z.array(TimelineSection).default(() => DEFAULT_SECTIONS.map((s) => ({ ...s }))),
    clips: z.array(TimelineClip).default([]),
    notes: z.array(TimelineNote).default([]),
  }),
);
export type TimelineContent = z.infer<typeof TimelineContent>;

export const totalSec = (c: TimelineContent) => c.sections.reduce((n, s) => n + s.sec, 0);

export class TimelineElement extends BoardElement<TimelineContent> {
  readonly type = "timeline";
  readonly label = "Timeline";
  readonly contentSchema = TimelineContent;
  readonly defaultSize = { w: 960, h: 300 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    // Sections are edited via the header's "Sections" button; double-click on clips flies to the card instead.
    editableText: false,
  };
  defaultContent(): TimelineContent {
    return TimelineContent.parse({});
  }
  toAIContext(el: ElementRecord<TimelineContent>, helpers: AIContextHelpers) {
    const c = el.content;
    const secs = sectionRanges(c.sections)
      .map((r) => `${r.label} ${fmtSec(r.sec)} (${Math.round(coverage(c.clips, r).pct)}% covered)`)
      .join(", ");
    const clips = c.clips.map((k) => `${helpers.ref(k.elementId)}@${fmtSec(k.start)}+${fmtSec(k.len)}`).join(" ");
    const notes = c.notes.map((n) => `"${n.text}"@${fmtSec(n.start)}`).join(" ");
    return `Timeline "${c.title}": runtime ${fmtRuntime(totalSec(c))}; ${secs || "no sections"}; clips: ${clips || "none"}; idea track: ${notes || "empty"}`;
  }
  plainText(el: ElementRecord<TimelineContent>) {
    return [el.content.title, ...el.content.sections.map((s) => s.label), ...el.content.notes.map((n) => n.text)].join(" ");
  }
}
