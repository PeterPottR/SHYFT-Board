import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { ShotMove, ShotSize } from "@/core/production/records";
import { ASPECTS, GUIDES, hfov } from "./optics";

/**
 * Storyboard frame with real framing. Standalone for now (linking to `ShotRecord` is phase 4).
 * The music timeline reads `number`, `durationSec`, `size` and `lensMm` duck-typed: keep those names.
 */
export const ShotFrameContent = z.object({
  number: z.string().default("1"),
  size: ShotSize.default("MS"),
  lensMm: z.number().positive().max(2000).default(35),
  sensor: z.enum(["FF", "S35"]).default("FF"),
  move: ShotMove.default("static"),
  durationSec: z.number().min(0).max(3600).default(3),
  aspect: z.enum(ASPECTS).default("16:9"),
  guides: z.array(z.enum(GUIDES)).default([]),
  /** Action safe 93 %, title safe 90 %. */
  safe: z.boolean().default(false),
  description: z.string().default(""),
  assetId: z.string().nullable().default(null),
  thumbId: z.string().nullable().default(null),
});
export type ShotFrameContent = z.infer<typeof ShotFrameContent>;

/** Content with defaults filled in: synced rows and share snapshots are only validated at the record level. */
export function shotFrameOf(raw: unknown): ShotFrameContent {
  const r = ShotFrameContent.safeParse(raw);
  return r.success ? r.data : ShotFrameContent.parse({});
}

export const MOVE_LABEL: Record<ShotFrameContent["move"], string> = {
  static: "Static",
  pan: "Pan",
  tilt: "Tilt",
  "push-in": "Push-in",
  "pull-out": "Pull-out",
  track: "Track",
  follow: "Follow",
  lead: "Lead",
  orbit: "Orbit",
  "crane-up": "Crane up",
  "crane-down": "Crane down",
  reveal: "Reveal",
  whip: "Whip",
};

export const fmtSec = (s: number) => `${Number.isInteger(s) ? s : s.toFixed(1)}s`;

/** "#12 · CU · 35mm 54° · Push-in · 3s" */
export function shotLine(c: ShotFrameContent): string {
  return [
    `#${c.number}`,
    c.size,
    `${c.lensMm}mm ${Math.round(hfov(c.lensMm, c.sensor))}°`,
    MOVE_LABEL[c.move],
    fmtSec(c.durationSec),
  ].join(" · ");
}

export class ShotFrameElement extends BoardElement<ShotFrameContent> {
  readonly type = "shot-frame";
  readonly label = "Shot frame";
  readonly contentSchema = ShotFrameContent;
  readonly defaultSize = { w: 320, h: 256 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    // Double-click / Enter opens the field form.
    editableText: true,
  };
  defaultContent(): ShotFrameContent {
    return ShotFrameContent.parse({});
  }
  /** New frames continue the board's numbering (1, 2, 3…) instead of all starting at #1. */
  initialContent(siblings: ElementRecord[]): Partial<ShotFrameContent> {
    const used = siblings
      .filter((e) => e.type === this.type)
      .map((e) => parseInt(String((e.content as { number?: unknown }).number ?? ""), 10))
      .filter((n) => Number.isFinite(n));
    return { number: String(used.length ? Math.max(...used) + 1 : 1) };
  }
  toAIContext(el: ElementRecord<ShotFrameContent>) {
    const c = shotFrameOf(el.content);
    return `Shot frame ${shotLine(c)} (${c.sensor}, ${c.aspect}${c.assetId ? ", with image" : ""})${c.description ? `: ${c.description.replace(/\s+/g, " ")}` : ""}`;
  }
  plainText(el: ElementRecord<ShotFrameContent>) {
    const c = shotFrameOf(el.content);
    return [`#${c.number}`, c.size, c.description].filter(Boolean).join(" ");
  }
}
