import { z } from "zod";

/**
 * Board-layer records. The store holds plain, serializable records (Immer-friendly, persistable, diffable);
 * behaviour per element type lives in stateless `BoardElement` handlers (see BoardElement.ts).
 */

export const Actor = z.enum(["user", "ai"]);
export type Actor = z.infer<typeof Actor>;

export const ColorTag = z.enum(["none", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray"]);
export type ColorTag = z.infer<typeof ColorTag>;

export const ProjectType = z.enum(["brand-film", "spec", "music-video", "event", "automotive", "product-launch", "other"]);
export type ProjectType = z.infer<typeof ProjectType>;

export const ProjectStatus = z.enum(["draft", "pitching", "approved", "pre-viz", "shooting", "post", "delivered"]);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

const Timestamps = { createdAt: z.string(), updatedAt: z.string() };

/** Mood image painted behind the board (screen-space, not part of the canvas). */
export const ProjectBackground = z.object({
  source: z.literal("asset"),
  assetId: z.string(),
  thumbId: z.string().nullable(),
  blur: z.number().min(0).max(40),
  dim: z.number().min(0).max(0.9),
  saturation: z.number().min(0).max(1.5),
  /** Texture library item it came from (null for uploads). */
  libraryId: z.string().nullable(),
});
export type ProjectBackground = z.infer<typeof ProjectBackground>;

/** A view-only share link: the snapshot lives in the public "board-shares" bucket under `token`. */
export const ProjectShare = z.object({ token: z.string().regex(/^[A-Za-z0-9]{20,64}$/), createdAt: z.string() });
export type ProjectShare = z.infer<typeof ProjectShare>;

export const ProjectRecord = z.object({
  id: z.string(),
  title: z.string().min(1),
  client: z.string(),
  type: ProjectType,
  status: ProjectStatus,
  deadline: z.string().nullable(),
  coverElementId: z.string().nullable(),
  rootBoardId: z.string(),
  activeGearProfileId: z.string().nullable(),
  /** Optional so projects saved before backgrounds existed still parse. */
  background: ProjectBackground.nullable().optional(),
  /** Optional so projects saved before sharing existed still parse. */
  share: ProjectShare.nullable().optional(),
  ...Timestamps,
});
export type ProjectRecord = z.infer<typeof ProjectRecord>;

export const BoardRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  parentBoardId: z.string().nullable(),
  title: z.string(),
  ...Timestamps,
});
export type BoardRecord = z.infer<typeof BoardRecord>;

export const ElementRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  boardId: z.string(),
  type: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  z: z.number(),
  rotation: z.number(),
  /** Column / section membership. */
  parentId: z.string().nullable(),
  color: ColorTag,
  locked: z.boolean(),
  /** Type-specific payload, validated by the element type's own schema. */
  content: z.unknown(),
  createdBy: Actor,
  ...Timestamps,
});
export type ElementRecord<TContent = unknown> = Omit<z.infer<typeof ElementRecord>, "content"> & { content: TContent };

export const ConnectorStyle = z.enum(["solid", "dashed"]);
export const ConnectorSide = z.enum(["left", "right", "top", "bottom"]);
export type ConnectorSide = z.infer<typeof ConnectorSide>;
export const ConnectorRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  boardId: z.string(),
  fromId: z.string(),
  toId: z.string(),
  style: ConnectorStyle,
  curved: z.boolean(),
  label: z.string(),
  /** Line colour ("none"/missing = default white) and stroke width in px; optional so older connectors still parse. */
  color: ColorTag.optional(),
  width: z.number().min(0.5).max(12).optional(),
  /** Sides the line was drawn from / dropped on; missing = facing sides picked automatically. */
  fromSide: ConnectorSide.optional(),
  toSide: ConnectorSide.optional(),
  createdBy: Actor,
  ...Timestamps,
});
export type ConnectorRecord = z.infer<typeof ConnectorRecord>;

export const CommentRecord = z.object({
  id: z.string(),
  projectId: z.string(),
  elementId: z.string(),
  parentCommentId: z.string().nullable(),
  author: z.object({ kind: z.enum(["owner", "guest"]), name: z.string() }),
  body: z.string().min(1),
  resolved: z.boolean(),
  ...Timestamps,
});
export type CommentRecord = z.infer<typeof CommentRecord>;
