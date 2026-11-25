import { z } from "zod";
import { Actor, ColorTag } from "../board/records";

/** Production-layer records. Every AI-derived item keeps `sourceElementIds` back to the board. */

const Timestamps = { createdAt: z.string(), updatedAt: z.string() };

export const TimeOfDay = z.enum(["dawn", "morning", "midday", "afternoon", "golden-hour", "blue-hour", "night", "any"]);

export const SceneRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  order: z.number(),
  title: z.string().min(1),
  color: ColorTag,
  scenarioText: z.string(),
  location: z.string(),
  timeOfDay: TimeOfDay,
  sourceElementIds: z.array(z.string()),
  createdBy: Actor,
  ...Timestamps,
});
export type SceneRecord = z.infer<typeof SceneRecord>;

export const ShotSize = z.enum(["EWS", "WS", "MWS", "MS", "MCU", "CU", "ECU", "INSERT", "MACRO"]);
export type ShotSize = z.infer<typeof ShotSize>;

export const ShotSupport = z.enum(["handheld", "gimbal", "tripod", "slider", "drone", "crane", "vehicle", "shoulder"]);
export const ShotMove = z.enum([
  "static",
  "pan",
  "tilt",
  "push-in",
  "pull-out",
  "track",
  "follow",
  "lead",
  "orbit",
  "crane-up",
  "crane-down",
  "reveal",
  "whip",
]);
export const ShotMovement = z.object({ support: ShotSupport, move: ShotMove, note: z.string() });
export type ShotMovement = z.infer<typeof ShotMovement>;

export const ShotStatus = z.enum(["planned", "shot", "cut"]);
export const ShotPriority = z.enum(["must", "nice"]);

export const ShotRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  sceneId: z.string(),
  number: z.number().int().positive(),
  size: ShotSize,
  angle: z.string(),
  movement: ShotMovement,
  lensMm: z.number().positive(),
  fps: z.number().positive(),
  description: z.string(),
  keyFeature: z.string(),
  durationSec: z.number().nonnegative(),
  audioNote: z.string(),
  frameElementId: z.string().nullable(),
  status: ShotStatus,
  done: z.boolean(),
  priority: ShotPriority,
  /** Reserved for the future lighting integration. Unused. */
  lightingSetupId: z.string().nullable(),
  sourceElementIds: z.array(z.string()),
  createdBy: Actor,
  ...Timestamps,
});
export type ShotRecord = z.infer<typeof ShotRecord>;

export const ScriptBlock = z.object({ sceneId: z.string().nullable(), heading: z.string(), text: z.string() });
export const ScriptVersionRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  label: z.string(),
  blocks: z.array(ScriptBlock),
  diffFromId: z.string().nullable(),
  createdBy: Actor,
  ...Timestamps,
});
export type ScriptVersionRecord = z.infer<typeof ScriptVersionRecord>;

export const ShootDaySlot = z.object({ shotId: z.string(), estMinutes: z.number().nonnegative(), note: z.string() });
export const ShootDayRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  date: z.string().nullable(),
  location: z.string(),
  callTime: z.string(),
  slots: z.array(ShootDaySlot),
  notes: z.string(),
  createdBy: Actor,
  ...Timestamps,
});
export type ShootDayRecord = z.infer<typeof ShootDayRecord>;

export const Lens = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("prime"), name: z.string(), mm: z.number().positive(), maxAperture: z.number().positive() }),
  z.object({
    kind: z.literal("zoom"),
    name: z.string(),
    minMm: z.number().positive(),
    maxMm: z.number().positive(),
    maxAperture: z.number().positive(),
  }),
]);
export type Lens = z.infer<typeof Lens>;

export const GearProfileRecord = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  name: z.string(),
  bodies: z.array(z.object({ name: z.string(), maxFps: z.number().positive(), sensor: z.string() })),
  lenses: z.array(Lens),
  support: z.array(ShotSupport),
  lights: z.array(z.string()),
  style: z.string(),
  ...Timestamps,
});
export type GearProfileRecord = z.infer<typeof GearProfileRecord>;
