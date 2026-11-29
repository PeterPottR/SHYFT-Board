import type { Draft } from "immer";
import { z } from "zod";
import type { BoardElement } from "../board/BoardElement";
import {
  BoardRecord,
  ColorTag,
  ConnectorRecord,
  ConnectorStyle,
  ElementRecord,
  ProjectBackground,
  ProjectRecord,
  ProjectShare,
  ProjectStatus,
} from "../board/records";
import type { DocState } from "../state";
import { defineCommand } from "./registry";
import { CommandError } from "./types";

/** Looks up an element type handler, so content edits are validated by the owning type. */
export type ElementTypeLookup = (type: string) => BoardElement<unknown> | undefined;

function requireElement(draft: Draft<DocState>, id: string, type: string) {
  const el = draft.elements[id];
  if (!el) throw new CommandError(`Element ${id} not found`, type);
  return el;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- projects & boards ----------

export const createProject = defineCommand({
  type: "project/create",
  schema: z.object({ project: ProjectRecord, rootBoard: BoardRecord }),
  label: (p) => `Create project “${p.project.title}”`,
  apply(draft, { project, rootBoard }) {
    if (draft.projects[project.id]) throw new CommandError(`Project ${project.id} exists`, "project/create");
    draft.projects[project.id] = project;
    draft.boards[rootBoard.id] = rootBoard;
  },
});

export const updateProject = defineCommand({
  type: "project/update",
  schema: z.object({
    id: z.string(),
    patch: z
      .object({
        title: z.string().min(1),
        client: z.string(),
        status: ProjectStatus,
        deadline: z.string().nullable(),
        coverElementId: z.string().nullable(),
        activeGearProfileId: z.string().nullable(),
        background: ProjectBackground.nullable(),
        share: ProjectShare.nullable(),
      })
      .partial(),
  }),
  label: (p) => (p.patch.status ? `Set status to ${p.patch.status}` : "Edit project"),
  apply(draft, { id, patch }, ctx) {
    const project = draft.projects[id];
    if (!project) throw new CommandError(`Project ${id} not found`, "project/update");
    Object.assign(project, patch, { updatedAt: ctx.now });
  },
});

export const createBoard = defineCommand({
  type: "board/create",
  schema: z.object({ board: BoardRecord }),
  label: (p) => `Create board “${p.board.title}”`,
  apply(draft, { board }) {
    if (!draft.projects[board.projectId]) throw new CommandError(`Project ${board.projectId} not found`, "board/create");
    draft.boards[board.id] = board;
  },
});

// ---------- elements ----------

export function elementCommands(lookup: ElementTypeLookup) {
  const validateContent = (type: string, content: unknown, cmd: string) => {
    const handler = lookup(type);
    if (!handler) throw new CommandError(`Unknown element type "${type}"`, cmd);
    const r = handler.contentSchema.safeParse(content);
    if (!r.success) throw new CommandError(`Invalid ${type} content: ${r.error.message}`, cmd);
    return r.data;
  };

  const createElements = defineCommand({
    type: "element/create",
    schema: z.object({ elements: z.array(ElementRecord).min(1) }),
    label: (p) => (p.elements.length === 1 ? `Add ${p.elements[0].type}` : `Add ${plural(p.elements.length, "element")}`),
    apply(draft, { elements }) {
      for (const el of elements) {
        if (draft.elements[el.id]) throw new CommandError(`Element ${el.id} exists`, "element/create");
        if (!draft.boards[el.boardId]) throw new CommandError(`Board ${el.boardId} not found`, "element/create");
        draft.elements[el.id] = { ...el, content: validateContent(el.type, el.content, "element/create") };
      }
    },
  });

  const geometryPatch = z
    .object({
      x: z.number(),
      y: z.number(),
      w: z.number().positive(),
      h: z.number().positive(),
      z: z.number(),
      rotation: z.number(),
      parentId: z.string().nullable(),
      color: ColorTag,
      locked: z.boolean(),
      boardId: z.string(),
    })
    .partial();

  const updateElements = defineCommand({
    type: "element/update",
    schema: z.object({ updates: z.array(z.object({ id: z.string(), patch: geometryPatch })).min(1) }),
    label: (p) => (p.updates.length === 1 ? "Edit element" : `Edit ${plural(p.updates.length, "element")}`),
    apply(draft, { updates }, ctx) {
      for (const { id, patch } of updates) {
        const el = requireElement(draft, id, "element/update");
        if (patch.parentId && !draft.elements[patch.parentId])
          throw new CommandError(`Parent ${patch.parentId} not found`, "element/update");
        if (patch.parentId === id) throw new CommandError("Element cannot contain itself", "element/update");
        Object.assign(el, patch);
        el.updatedAt = ctx.now;
        if (ctx.actor === "user") el.createdBy = "user";
      }
    },
  });

  /** Replaces the type-specific content (merged shallowly), validated by the element type. */
  const updateContent = defineCommand({
    type: "element/content",
    schema: z.object({ id: z.string(), content: z.record(z.string(), z.unknown()) }),
    label: () => "Edit content",
    apply(draft, { id, content }, ctx) {
      const el = requireElement(draft, id, "element/content");
      const base = typeof el.content === "object" && el.content !== null ? el.content : {};
      el.content = validateContent(el.type, { ...base, ...content }, "element/content");
      el.updatedAt = ctx.now;
      if (ctx.actor === "user") el.createdBy = "user";
    },
  });

  const moveElements = defineCommand({
    type: "element/move",
    schema: z.object({ moves: z.array(z.object({ id: z.string(), x: z.number(), y: z.number() })).min(1) }),
    label: (p) => (p.moves.length === 1 ? "Move element" : `Move ${plural(p.moves.length, "element")}`),
    apply(draft, { moves }, ctx) {
      for (const m of moves) {
        const el = requireElement(draft, m.id, "element/move");
        if (el.locked) continue;
        el.x = m.x;
        el.y = m.y;
        el.updatedAt = ctx.now;
      }
    },
  });

  /** Deletes elements plus their connectors and comments; children of deleted containers are detached, not deleted. */
  const deleteElements = defineCommand({
    type: "element/delete",
    schema: z.object({ ids: z.array(z.string()).min(1) }),
    label: (p) => (p.ids.length === 1 ? "Delete element" : `Delete ${plural(p.ids.length, "element")}`),
    apply(draft, { ids }) {
      const gone = new Set(ids);
      for (const id of ids) requireElement(draft, id, "element/delete");
      for (const id of ids) delete draft.elements[id];
      for (const el of Object.values(draft.elements)) if (el.parentId && gone.has(el.parentId)) el.parentId = null;
      for (const c of Object.values(draft.connectors)) if (gone.has(c.fromId) || gone.has(c.toId)) delete draft.connectors[c.id];
      for (const c of Object.values(draft.comments)) if (gone.has(c.elementId)) delete draft.comments[c.id];
      for (const s of Object.values(draft.shots)) if (s.frameElementId && gone.has(s.frameElementId)) s.frameElementId = null;
    },
  });

  return { createElements, updateElements, updateContent, moveElements, deleteElements };
}

// ---------- connectors ----------

export const createConnector = defineCommand({
  type: "connector/create",
  schema: z.object({ connector: ConnectorRecord }),
  label: () => "Connect",
  apply(draft, { connector }) {
    if (connector.fromId === connector.toId) throw new CommandError("Cannot connect an element to itself", "connector/create");
    requireElement(draft, connector.fromId, "connector/create");
    requireElement(draft, connector.toId, "connector/create");
    draft.connectors[connector.id] = connector;
  },
});

export const updateConnector = defineCommand({
  type: "connector/update",
  schema: z.object({
    id: z.string(),
    patch: z
      .object({
        style: ConnectorStyle,
        curved: z.boolean(),
        label: z.string(),
        color: ColorTag,
        width: z.number().min(0.5).max(12),
      })
      .partial(),
  }),
  label: () => "Edit connector",
  apply(draft, { id, patch }, ctx) {
    const c = draft.connectors[id];
    if (!c) throw new CommandError(`Connector ${id} not found`, "connector/update");
    Object.assign(c, patch, { updatedAt: ctx.now });
  },
});

export const deleteConnectors = defineCommand({
  type: "connector/delete",
  schema: z.object({ ids: z.array(z.string()).min(1) }),
  label: (p) => (p.ids.length === 1 ? "Delete connector" : `Delete ${plural(p.ids.length, "connector")}`),
  apply(draft, { ids }) {
    for (const id of ids) delete draft.connectors[id];
  },
});
