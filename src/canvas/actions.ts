"use client";

import type { Draft } from "immer";
import type { ColorTag, ConnectorRecord, ConnectorSide, ElementRecord } from "@/core/board/records";
import { createConnector } from "@/core/commands";
import { newId, systemClock } from "@/core/ids";
import type { DocState } from "@/core/state";
import { importImageFile } from "@/data/assets";
import { fetchRemoteImage } from "@/integrations/remote-image/fetch";
import { elementRegistry } from "@/elements/registry";
import { getWorkspace } from "@/state/workspace";
import { align, distribute, tidyGrid, type Align } from "./arrange";
import { center, containsPoint, union, type Point, type Rect } from "./geometry";
import { applyMove, planChanges, rectsOf, relayoutStacks, withDescendants, type HandlerLookup } from "./operations";
import type { CanvasRuntime } from "./runtime";
import { selection } from "./stores";

/**
 * High-level board actions used by input handlers, toolbars and the command palette.
 * Each one plans its changes on a draft and dispatches them as a single labelled, undoable batch.
 */

export const lookup: HandlerLookup = (t) => elementRegistry.find(t)?.handler;

function commit(label: string, recipe: (d: Draft<DocState>) => void, mergeKey?: string): boolean {
  const { bus } = getWorkspace();
  const commands = planChanges(bus.state, recipe);
  if (!commands.length) return false;
  bus.dispatch(commands, { label, mergeKey });
  return true;
}

const maxZ = (state: DocState, boardId: string) =>
  Object.values(state.elements).reduce((m, e) => (e.boardId === boardId ? Math.max(m, e.z) : m), 0);

/** Places a new element on the board, adopting the column / section under the drop point. */
function place(d: Draft<DocState>, rt: CanvasRuntime, el: ElementRecord, at: Point): void {
  d.elements[el.id] = el;
  const handler = lookup(el.type);
  if (handler?.capabilities.containsChildren) return;
  const hit = Object.values(d.elements)
    .filter(
      (o) => o.id !== el.id && o.boardId === rt.boardId && lookup(o.type)?.capabilities.containsChildren && containsPoint(o, at),
    )
    .sort(
      (a, b) =>
        (lookup(a.type)?.capabilities.childLayout === "stack" ? -1 : 0) -
          (lookup(b.type)?.capabilities.childLayout === "stack" ? -1 : 0) || a.w * a.h - b.w * b.h,
    )[0];
  if (!hit) return;
  el.parentId = hit.id;
  if (lookup(hit.type)?.capabilities.childLayout === "stack") {
    const h = lookup(hit.type)!;
    hit.content = h.withChildOrder(hit, [...h.childOrder(hit), el.id]);
    relayoutStacks(d, lookup, [hit.id]);
  }
}

/** Nearest spot to `at` (spiral search) where a w×h card does not overlap other cards. Frames don't count. */
export function findFreeSpot(rt: CanvasRuntime, at: Point, w: number, h: number): Point {
  const state = getWorkspace().bus.state;
  const blocked = (p: Point) =>
    [...rt.index.query({ x: p.x - w / 2 - 16, y: p.y - h / 2 - 16, w: w + 32, h: h + 32 })].some(
      (id) => lookup(state.elements[id]?.type ?? "")?.capabilities.childLayout !== "free",
    );
  if (!blocked(at)) return at;
  const step = 40;
  for (let ring = 1; ring < 40; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (const p of [
        { x: at.x + i * step, y: at.y - ring * step },
        { x: at.x + ring * step, y: at.y + i * step },
        { x: at.x + i * step, y: at.y + ring * step },
        { x: at.x - ring * step, y: at.y + i * step },
      ]) {
        if (!blocked(p)) return p;
      }
    }
  }
  return at;
}

export function createElementAt(
  rt: CanvasRuntime,
  type: string,
  at: Point,
  init: { content?: Record<string, unknown>; w?: number; h?: number; avoidOverlap?: boolean } = {},
): string {
  const handler = elementRegistry.get(type).handler;
  const { bus } = getWorkspace();
  const w = init.w ?? handler.defaultSize.w;
  const h = init.h ?? handler.defaultSize.h;
  if (init.avoidOverlap) at = findFreeSpot(rt, at, w, h);
  // Types may derive defaults from the board (e.g. the next shot number).
  const derived = (handler as { initialContent?: (siblings: ElementRecord[]) => Record<string, unknown> }).initialContent?.(
    Object.values(bus.state.elements).filter((e) => e.boardId === rt.boardId),
  );
  const el = handler.create({
    projectId: rt.projectId,
    boardId: rt.boardId,
    x: Math.round(at.x - w / 2),
    y: Math.round(at.y - h / 2),
    w,
    h,
    z: handler.capabilities.childLayout === "free" ? 0 : maxZ(bus.state, rt.boardId) + 1,
    content: derived ? { ...derived, ...init.content } : init.content,
    now: systemClock(),
  });
  commit(`Add ${handler.label.toLowerCase()}`, (d) => place(d, rt, el, at));
  if (init.avoidOverlap) revealIfHidden(rt, el); // auto-placed cards only; drops land where the user pointed
  if (handler.capabilities.editableText) selection.edit(el.id);
  else selection.select([el.id]);
  return el.id;
}

/** Pans (same zoom) so a new card is fully visible above the bottom toolbar; its form often opens right away. */
function revealIfHidden(rt: CanvasRuntime, r: Rect): void {
  const { w, h } = rt.camera.viewportSize;
  const z = rt.camera.value.zoom;
  const tl = rt.camera.screenToWorld({ x: 16, y: 72 });
  const br = rt.camera.screenToWorld({ x: w - 16, y: h - 110 });
  if (r.x >= tl.x && r.y >= tl.y && r.x + r.w <= br.x && r.y + r.h <= br.y) return;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  void rt.camera.flyTo({ zoom: z, x: w / 2 - cx * z, y: (72 + h - 110) / 2 - cy * z }, 300);
}

/** Deletes unlocked elements (locked ones are skipped everywhere: toolbar, ⌫, ⌘X). Children of a deleted container stay on the board, detached. */
export function deleteElements(requested: readonly string[]): void {
  const state = getWorkspace().bus.state;
  const ids = requested.filter((id) => state.elements[id] && !state.elements[id].locked);
  if (!ids.length) return;
  commit(ids.length === 1 ? "Delete element" : `Delete ${ids.length} elements`, (d) => {
    const stacks = new Set<string>();
    const gone = new Set(ids);
    for (const id of ids) {
      const parent = d.elements[id]?.parentId;
      if (parent) stacks.add(parent);
      delete d.elements[id];
    }
    for (const el of Object.values(d.elements)) if (el.parentId && gone.has(el.parentId)) el.parentId = null;
    for (const c of Object.values(d.connectors)) if (gone.has(c.fromId) || gone.has(c.toId)) delete d.connectors[c.id];
    relayoutStacks(
      d,
      lookup,
      [...stacks].filter((s) => d.elements[s]),
    );
  });
  selection.clear();
}

export function deleteConnectors(ids: readonly string[]): void {
  commit("Delete connector", (d) => {
    for (const id of ids) delete d.connectors[id];
  });
  selection.clear();
}

/** Deep duplicate: descendants, container order and connectors between copies are remapped. */
export function duplicate(rt: CanvasRuntime, ids: readonly string[], offset: Point = { x: 32, y: 32 }): string[] {
  const { bus } = getWorkspace();
  const state = bus.state;
  const all = withDescendants(state, ids);
  const map = new Map([...all].map((id) => [id, newId("element")]));
  const now = systemClock();
  // New copies stack directly above everything, keeping their relative order (z stays small: no doubling).
  const z0 = maxZ(state, rt.boardId) + 1;
  const rank = new Map([...all].sort((a, b) => state.elements[a].z - state.elements[b].z).map((id, i) => [id, i]));
  commit(ids.length === 1 ? "Duplicate element" : `Duplicate ${ids.length} elements`, (d) => {
    for (const id of all) {
      const src = state.elements[id];
      const handler = lookup(src.type);
      let content = structuredClone(src.content);
      if (handler?.capabilities.childLayout === "stack") {
        content = handler.withChildOrder(
          { ...src, content },
          handler.childOrder(src).map((c) => map.get(c) ?? c),
        );
      }
      d.elements[map.get(id)!] = {
        ...src,
        id: map.get(id)!,
        x: src.x + offset.x,
        y: src.y + offset.y,
        z: z0 + rank.get(id)!,
        parentId: src.parentId ? (map.get(src.parentId) ?? src.parentId) : null,
        content,
        createdBy: "user",
        createdAt: now,
        updatedAt: now,
      };
    }
    for (const c of Object.values(state.connectors)) {
      if (all.has(c.fromId) && all.has(c.toId)) {
        const id = newId("connector");
        d.connectors[id] = { ...c, id, fromId: map.get(c.fromId)!, toId: map.get(c.toId)!, createdAt: now, updatedAt: now };
      }
    }
    const parents = new Set(ids.map((id) => d.elements[map.get(id)!].parentId).filter((p): p is string => !!p));
    for (const p of parents) {
      const parent = d.elements[p];
      const h = lookup(parent.type);
      if (h?.capabilities.childLayout === "stack") {
        const order = h.childOrder(parent);
        const copies = ids.filter((id) => state.elements[id].parentId === p).map((id) => map.get(id)!);
        parent.content = h.withChildOrder(parent, [...order, ...copies]);
      }
    }
    relayoutStacks(d, lookup, parents);
  });
  const copies = ids.map((id) => map.get(id)!);
  selection.select(copies);
  return copies;
}

export function moveCommit(input: Parameters<typeof applyMove>[2], label = "Move"): void {
  commit(input.ids.length > 1 ? `${label} ${input.ids.length} elements` : label, (d) => applyMove(d, lookup, input));
}

export function resizeCommit(
  id: string,
  rect: Rect,
  mergeKey?: string,
  moves?: ReadonlyMap<string, { dx: number; dy: number }>,
): void {
  commit(
    "Resize",
    (d) => {
      const e = d.elements[id];
      if (!e) return;
      Object.assign(e, { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) });
      // Cards a section's border pushed along move in the same undo step.
      for (const [cid, m] of moves ?? []) {
        const c = d.elements[cid];
        if (c) Object.assign(c, { x: Math.round(c.x + m.dx), y: Math.round(c.y + m.dy) });
      }
      if (e.parentId) relayoutStacks(d, lookup, [e.parentId]);
      if (lookup(e.type)?.capabilities.childLayout === "stack") relayoutStacks(d, lookup, [e.id]);
    },
    mergeKey,
  );
}

export function setColor(ids: readonly string[], color: ColorTag): void {
  commit("Set colour", (d) => {
    for (const id of ids) if (d.elements[id]) d.elements[id].color = color;
  });
}

export function toggleLock(ids: readonly string[]): void {
  const { bus } = getWorkspace();
  const lock = ids.some((id) => !bus.state.elements[id]?.locked);
  commit(lock ? "Lock" : "Unlock", (d) => {
    for (const id of ids) if (d.elements[id]) d.elements[id].locked = lock;
  });
}

export function bringToFront(rt: CanvasRuntime, ids: readonly string[]): void {
  const { bus } = getWorkspace();
  let z = maxZ(bus.state, rt.boardId);
  commit("Bring to front", (d) => {
    for (const id of ids)
      if (d.elements[id] && lookup(d.elements[id].type)?.capabilities.childLayout !== "free") d.elements[id].z = ++z;
  });
}

export function sendToBack(rt: CanvasRuntime, ids: readonly string[]): void {
  const { bus } = getWorkspace();
  let z = Object.values(bus.state.elements).reduce((m, e) => (e.boardId === rt.boardId ? Math.min(m, e.z) : m), 0);
  commit("Send to back", (d) => {
    for (const id of [...ids].reverse())
      if (d.elements[id] && lookup(d.elements[id].type)?.capabilities.childLayout !== "free") d.elements[id].z = --z;
  });
}

export type ArrangeKind = Align | "distribute-x" | "distribute-y" | "tidy";

export function arrange(ids: readonly string[], kind: ArrangeKind): void {
  const { bus } = getWorkspace();
  const free = ids.filter((id) => {
    const p = bus.state.elements[id]?.parentId;
    return !p || lookup(bus.state.elements[p]?.type ?? "")?.capabilities.childLayout !== "stack";
  });
  const items = rectsOf(bus.state, free);
  const moves =
    kind === "tidy"
      ? tidyGrid(items)
      : kind === "distribute-x"
        ? distribute(items, "x")
        : kind === "distribute-y"
          ? distribute(items, "y")
          : align(items, kind);
  commit(kind === "tidy" ? "Tidy up" : kind.startsWith("distribute") ? "Distribute" : "Align", (d) => {
    for (const m of moves) {
      const e = d.elements[m.id];
      const dx = Math.round(m.x - e.x); // align/distribute can land on fractions; keep the grid integral
      const dy = Math.round(m.y - e.y);
      if (dx || dy) applyMove(d, lookup, { ids: [m.id], dx, dy, dropTarget: null });
    }
  });
}

export function connect(
  rt: CanvasRuntime,
  fromId: string,
  toId: string,
  sides: { fromSide?: ConnectorSide; toSide?: ConnectorSide } = {},
): void {
  const { bus } = getWorkspace();
  const exists = Object.values(bus.state.connectors).some(
    (c) => (c.fromId === fromId && c.toId === toId) || (c.fromId === toId && c.toId === fromId),
  );
  if (exists || fromId === toId) return;
  const now = systemClock();
  const connector: ConnectorRecord = {
    id: newId("connector"),
    projectId: rt.projectId,
    boardId: rt.boardId,
    fromId,
    toId,
    style: "solid",
    curved: true,
    label: "",
    ...(sides.fromSide && { fromSide: sides.fromSide }),
    ...(sides.toSide && { toSide: sides.toSide }),
    createdBy: "user",
    createdAt: now,
    updatedAt: now,
  };
  bus.dispatch(createConnector({ connector }));
}

export function updateConnectorStyle(
  ids: readonly string[],
  patch: Partial<Pick<ConnectorRecord, "style" | "curved" | "color" | "width">>,
): void {
  commit("Edit connector", (d) => {
    for (const id of ids) if (d.connectors[id]) Object.assign(d.connectors[id], patch);
  });
}

// ---------- clipboard ----------

const CLIP_KIND = "shyft-board/elements@1";
interface ClipPayload {
  kind: typeof CLIP_KIND;
  elements: ElementRecord[];
  connectors: ConnectorRecord[];
}

export function serializeSelection(ids: readonly string[]): string | null {
  const { bus } = getWorkspace();
  const all = withDescendants(bus.state, ids);
  if (!all.size) return null;
  const payload: ClipPayload = {
    kind: CLIP_KIND,
    elements: [...all].map((id) => bus.state.elements[id]),
    connectors: Object.values(bus.state.connectors).filter((c) => all.has(c.fromId) && all.has(c.toId)),
  };
  return JSON.stringify(payload);
}

/** Pastes elements copied from any board of any project, centred at `at`. Returns false if not ours. */
export function pasteSerialized(rt: CanvasRuntime, text: string, at: Point): boolean {
  let payload: ClipPayload;
  try {
    payload = JSON.parse(text) as ClipPayload;
  } catch {
    return false;
  }
  if (payload?.kind !== CLIP_KIND || !Array.isArray(payload.elements)) return false;
  const valid = payload.elements.flatMap((raw) => {
    const t = elementRegistry.find((raw as { type?: string }).type ?? "");
    try {
      return t ? [t.handler.deserialize(raw)] : [];
    } catch {
      return [];
    }
  });
  if (!valid.length) return true;
  const ids = new Set(valid.map((e) => e.id));
  const roots = valid.filter((e) => !e.parentId || !ids.has(e.parentId));
  const box = union(valid)!;
  const c = center(box);
  const map = new Map(valid.map((e) => [e.id, newId("element")]));
  const now = systemClock();
  const z0 = maxZ(getWorkspace().bus.state, rt.boardId) + 1;
  commit("Paste", (d) => {
    for (const e of valid) {
      d.elements[map.get(e.id)!] = {
        ...e,
        id: map.get(e.id)!,
        projectId: rt.projectId,
        boardId: rt.boardId,
        x: e.x - c.x + at.x,
        y: e.y - c.y + at.y,
        z: e.z + z0,
        parentId: e.parentId && map.has(e.parentId) ? map.get(e.parentId)! : null,
        content:
          lookup(e.type)?.capabilities.childLayout === "stack"
            ? lookup(e.type)!.withChildOrder(
                e,
                lookup(e.type)!
                  .childOrder(e)
                  .flatMap((x) => (map.has(x) ? [map.get(x)!] : [])),
              )
            : e.content,
        createdAt: now,
        updatedAt: now,
      };
    }
    for (const con of payload.connectors ?? []) {
      if (!map.has(con.fromId) || !map.has(con.toId)) continue;
      const id = newId("connector");
      d.connectors[id] = {
        ...con,
        id,
        projectId: rt.projectId,
        boardId: rt.boardId,
        fromId: map.get(con.fromId)!,
        toId: map.get(con.toId)!,
        createdAt: now,
        updatedAt: now,
      };
    }
  });
  selection.select(roots.map((r) => map.get(r.id)!));
  return true;
}

// ---------- images ----------

/** Imports image files (drop / paste / picker) and lays them out in a row around `at`. */
export async function importImages(
  rt: CanvasRuntime,
  files: readonly File[],
  at: Point,
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (!images.length) return [];
  const { assets } = getWorkspace();
  const created: string[] = [];
  let x = at.x;
  let done = 0;
  onProgress?.(0, images.length);
  for (const file of images) {
    try {
      const img = await importImageFile(assets, file, file.name.replace(/\.[^.]+$/, ""));
      const w = 320;
      const h = Math.round((w * img.naturalH) / img.naturalW);
      const id = createElementAt(
        rt,
        "image",
        { x: x + w / 2, y: at.y },
        { w, h, content: { ...img, caption: null, captionOf: null } },
      );
      created.push(id);
      x += w + 24;
    } catch (err) {
      console.error("Image import failed", file.name, err);
    }
    onProgress?.(++done, images.length);
  }
  selection.select(created);
  return created;
}

/** Imports an image dragged or pasted from another web page (by URL). */
export async function importImageUrl(rt: CanvasRuntime, url: string, at: Point): Promise<string[]> {
  try {
    return await importImages(rt, [await fetchRemoteImage(url)], at);
  } catch (err) {
    console.error(err);
    return [];
  }
}
