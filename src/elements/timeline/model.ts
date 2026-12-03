import { z } from "zod";
import { BoardElement, type AIContextHelpers } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { beatsToSec, coverage, fmtRuntime, sectionRanges } from "./timing";

export const TimelineSection = z.object({ id: z.string(), label: z.string(), bars: z.number().int().min(1).max(512) });
export type TimelineSection = z.infer<typeof TimelineSection>;

export const TimelineClip = z.object({
  id: z.string(),
  elementId: z.string(),
  startBeat: z.number().min(0),
  lenBeats: z.number().positive(),
});
export type TimelineClip = z.infer<typeof TimelineClip>;

const DEFAULT_SECTIONS: TimelineSection[] = [
  { id: "s1", label: "Intro", bars: 4 },
  { id: "s2", label: "Verse", bars: 8 },
  { id: "s3", label: "Chorus", bars: 8 },
  { id: "s4", label: "Verse", bars: 8 },
  { id: "s5", label: "Chorus", bars: 8 },
  { id: "s6", label: "Outro", bars: 4 },
];

/** Song structure at a tempo, with board cards placed on it as beat-snapped clips. */
export const TimelineContent = z.object({
  title: z.string().default("Track"),
  bpm: z.number().min(30).max(300).default(120),
  beatsPerBar: z.number().int().min(1).max(12).default(4),
  sections: z.array(TimelineSection).default(() => DEFAULT_SECTIONS.map((s) => ({ ...s }))),
  clips: z.array(TimelineClip).default([]),
});
export type TimelineContent = z.infer<typeof TimelineContent>;

export const totalBeats = (c: TimelineContent) => c.sections.reduce((n, s) => n + s.bars, 0) * c.beatsPerBar;

export class TimelineElement extends BoardElement<TimelineContent> {
  readonly type = "timeline";
  readonly label = "Timeline";
  readonly contentSchema = TimelineContent;
  readonly defaultSize = { w: 960, h: 220 };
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
    const ranges = sectionRanges(c.sections, c.beatsPerBar);
    const secs = ranges.map((r) => `${r.label} ${r.bars} bars (${Math.round(coverage(c.clips, r).pct)}% covered)`).join(", ");
    const clips = c.clips.map((k) => `${helpers.ref(k.elementId)}@${k.startBeat}+${k.lenBeats}`).join(" ");
    return `Timeline "${c.title}": ${c.bpm} BPM, ${c.beatsPerBar}/4, runtime ${fmtRuntime(beatsToSec(totalBeats(c), c.bpm))}; ${secs || "no sections"}; clips (beat+len): ${clips || "none"}`;
  }
  plainText(el: ElementRecord<TimelineContent>) {
    return [el.content.title, ...el.content.sections.map((s) => s.label)].join(" ");
  }
}
