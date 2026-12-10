import { produce, type Draft } from "immer";
import type { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { createConnector, deleteConnectors, elementCommands, updateConnector, type Command } from "@/core/commands";
import type { DocState } from "@/core/state";
import { center, containsPoint, type Rect } from "./geometry";
import type { DropTarget } from "./stores";

/** Factories only (type + payload); validation happens in the bus's own registry. */
const el = elementCommands(() => undefined);

export type HandlerLookup = (type: string) => BoardElement<unknown> | undefined;

/**
 * Runs a mutable recipe against a copy of the document and turns the difference into commands.
 * UI gestures stay simple to write, and every change still goes through the CommandBus as data.
 */
export function planChanges(state: DocState, recipe: (draft: Draft<DocState>) => void): Command[] {
  const after = produce(state, recipe);
  return diffToCommands(state, after);
}

const GEOMETRY_KEYS = ["x", "y", "w", "h", "z", "rotation", "parentId", "color", "locked", "boardId"] as const;

export function diffToCommands(before: DocState, after: DocState): Command[] {
  const created: ElementRecord[] = [];
  const deleted: string[] = [];
  const updates: { id: string; patch: Record<string, unknown> }[] = [];
  const contents: Command[] = [];

  for (const id in after.elements) {
    const a = after.elements[id];
    const b = before.elements[id];
    if (!b) {
      created.push(a);
      continue;
    }
    if (a === b) continue;
    const patch: Record<string, unknown> = {};
    for (const k of GEOMETRY_KEYS) if (a[k] !== b[k]) patch[k] = a[k];
    if (Object.keys(patch).length) updates.push({ id, patch });
    if (a.content !== b.content) contents.push(el.updateContent({ id, content: a.content as Record<string, unknown> }));
  }
  for (const id in before.elements) if (!after.elements[id]) deleted.push(id);

  const commands: Command[] = [];
  if (created.length) commands.push(el.createElements({ elements: created }));
  if (updates.length) commands.push(el.updateElements({ updates }));
  commands.push(...contents);

  const goneEls = new Set(deleted);
  const connectorDeletes: string[] = [];
  for (const id in after.connectors) {
    const a = after.connectors[id];
    const b = before.connectors[id];
    if (!b) commands.push(createConnector({ connector: a }));
    else if (a !== b)
      commands.push(
        updateConnector({
          id,
          patch: {
            style: a.style,
            curved: a.curved,
            label: a.label,
            ...(a.color && { color: a.color }),
            ...(a.width && { width: a.width }),
          },
        }),
      );
  }
  for (const id in before.connectors) {
    const c = before.connectors[id];
    // Connectors of deleted elements are removed by element/delete's cascade.
    if (!after.connectors[id] && !goneEls.has(c.fromId) && !goneEls.has(c.toId)) connectorDeletes.push(id);
  }
  if (connectorDeletes.length) commands.push(deleteConnectors({ ids: connectorDeletes }));
  if (deleted.length) commands.push(el.deleteElements({ ids: deleted }));
  return commands;
}

// ---------- structure helpers (operate on plain or draft state) ----------

export function childrenOf(state: DocState, parentId: string): ElementRecord[] {
  return Object.values(state.elements).filter((e) => e.parentId === parentId);
}

/** `ids` plus everything nested inside them (section → column → card). */
export function withDescendants(state: DocState, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  const byParent = new Map<string, string[]>();
  for (const e of Object.values(state.elements)) {
    if (!e.parentId) continue;
    const list = byParent.get(e.parentId) ?? [];
    list.push(e.id);
    byParent.set(e.parentId, list);
  }
  const queue = [...out];
  while (queue.length) {
    for (const child of byParent.get(queue.pop()!) ?? []) {
      if (!out.has(child)) {
        out.add(child);
        queue.push(child);
      }
    }
  }
  return out;
}

/** Re-flows stack containers (columns): order, child widths, positions, container height. */
export function relayoutStacks(d: Draft<DocState>, lookup: HandlerLookup, containerIds: Iterable<string>): void {
  for (const cid of new Set(containerIds)) {
    const container = d.elements[cid];
    if (!container) continue;
    const handler = lookup(container.type);
    if (handler?.capabilities.childLayout !== "stack") continue;
    const members = Object.values(d.elements).filter((e) => e.parentId === cid);
    const memberIds = new Set(members.map((m) => m.id));
    const order = handler.childOrder(container).filter((id) => memberIds.has(id));
    for (const m of members) if (!order.includes(m.id)) order.push(m.id);
    container.content = handler.withChildOrder(container, order);

    const probe = handler.layoutStack(container, members);
    const innerW = probe.positions[0]?.w;
    for (const m of members) {
      if (innerW && m.w !== innerW) {
        const aspect = lookup(m.type)?.capabilities.aspectLocked;
        if (aspect) m.h = Math.round((m.h * innerW) / m.w);
        m.w = innerW;
      }
    }
    const layout = handler.layoutStack(container, members);
    for (const p of layout.positions) {
      const m = d.elements[p.id];
      m.x = p.x;
      m.y = p.y;
      m.w = p.w;
    }
    container.h = layout.height;
  }
}

function freeContainerAt(d: DocState, lookup: HandlerLookup, el: ElementRecord, exclude: Set<string>): string | null {
  const c = center(el);
  let best: { id: string; area: number } | null = null;
  for (const other of Object.values(d.elements)) {
    if (other.boardId !== el.boardId || exclude.has(other.id)) continue;
    if (lookup(other.type)?.capabilities.childLayout !== "free") continue;
    if (!containsPoint(other, c)) continue;
    const area = other.w * other.h;
    if (!best || area < best.area) best = { id: other.id, area };
  }
  return best?.id ?? null;
}

export interface MoveInput {
  /** Top-level dragged ids (descendants move along automatically). */
  ids: readonly string[];
  dx: number;
  dy: number;
  dropTarget: DropTarget | null;
}

/** Applies a finished drag: translate, then resolve column insertion / section membership, then re-flow columns. */
export function applyMove(d: Draft<DocState>, lookup: HandlerLookup, { ids, dx, dy, dropTarget }: MoveInput): void {
  const moving = withDescendants(d, ids);
  const touchedStacks = new Set<string>();
  for (const id of moving) {
    const e = d.elements[id];
    if (!e || e.locked) continue;
    e.x += dx;
    e.y += dy;
  }
  const isStack = (id: string | null) => !!id && lookup(d.elements[id]?.type ?? "")?.capabilities.childLayout === "stack";

  for (const id of ids) {
    const e = d.elements[id];
    if (!e) continue;
    const oldParent = e.parentId;
    if (isStack(oldParent)) touchedStacks.add(oldParent!);

    if (dropTarget && isStack(dropTarget.containerId) && !lookup(e.type)?.capabilities.containsChildren) {
      const container = d.elements[dropTarget.containerId];
      const handler = lookup(container.type)!;
      const order = handler.childOrder(container).filter((x) => x !== id && !ids.includes(x));
      const at = Math.min(dropTarget.index, order.length);
      order.splice(at, 0, ...ids.filter((x) => x === id));
      container.content = handler.withChildOrder(container, order);
      e.parentId = container.id;
      touchedStacks.add(container.id);
    } else if (!isStack(oldParent) || oldParent !== dropTarget?.containerId) {
      // Free placement: the smallest section under the element's centre becomes its parent.
      e.parentId = lookup(e.type)?.capabilities.childLayout === "free" ? null : freeContainerAt(d, lookup, e, moving);
    }
  }
  // Keep multi-card drops in their selection order.
  if (dropTarget && isStack(dropTarget.containerId)) {
    const container = d.elements[dropTarget.containerId];
    const handler = lookup(container.type)!;
    const order = handler.childOrder(container).filter((x) => !ids.includes(x));
    order.splice(Math.min(dropTarget.index, order.length), 0, ...ids.filter((x) => d.elements[x]?.parentId === container.id));
    container.content = handler.withChildOrder(container, order);
  }
  relayoutStacks(d, lookup, touchedStacks);
}

/** Index where a card dropped at world y lands in a stack container. */
export function stackIndexAt(
  state: DocState,
  lookup: HandlerLookup,
  containerId: string,
  worldY: number,
  excluding: ReadonlySet<string>,
): number {
  const container = state.elements[containerId];
  const handler = lookup(container.type);
  if (!handler) return 0;
  const order = handler.childOrder(container).filter((id) => !excluding.has(id) && state.elements[id]);
  let i = 0;
  for (const id of order) {
    const c = state.elements[id];
    if (worldY < c.y + c.h / 2) break;
    i++;
  }
  return i;
}

/** Stack containers under a world point, topmost-first by z. */
export function stackContainerAt(
  state: DocState,
  lookup: HandlerLookup,
  boardId: string,
  p: { x: number; y: number },
  exclude: ReadonlySet<string>,
): string | null {
  let best: ElementRecord | null = null;
  for (const e of Object.values(state.elements)) {
    if (e.boardId !== boardId || exclude.has(e.id)) continue;
    if (lookup(e.type)?.capabilities.childLayout !== "stack") continue;
    if (!containsPoint(e, p)) continue;
    if (!best || e.z > best.z) best = e;
  }
  return best?.id ?? null;
}

export function rectsOf(state: DocState, ids: Iterable<string>): (Rect & { id: string })[] {
  const out: (Rect & { id: string })[] = [];
  for (const id of ids) {
    const e = state.elements[id];
    if (e) out.push({ id, x: e.x, y: e.y, w: e.w, h: e.h });
  }
  return out;
}

export type Corner = "nw" | "ne" | "sw" | "se";
/** Breathing room kept between a frame's border and the cards it pushes. */
export const FRAME_PAD = 12;
const FRAME_MIN = { w: 160, h: 120 };

/**
 * Resizing a free container (section) from any corner by (dx, dy) world units. The frame never gets smaller than its
 * biggest card needs, and every direct child (with everything inside it) is pushed along by the moving border so
 * nothing sticks out, including cards that stuck out before the resize. Returns the new rect and the offsets to apply.
 */
export function resizeFrame(
  state: DocState,
  id: string,
  start: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  header = 0,
): { rect: Rect; moves: Map<string, { dx: number; dy: number }> } {
  const children = Object.values(state.elements).filter((e) => e.parentId === id);
  const minW = Math.max(FRAME_MIN.w, ...children.map((c) => c.w + FRAME_PAD * 2));
  const minH = Math.max(FRAME_MIN.h, ...children.map((c) => header + c.h + FRAME_PAD));
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  const w = Math.max(minW, corner.endsWith("w") ? start.w - dx : start.w + dx);
  const h = Math.max(minH, corner.startsWith("n") ? start.h - dy : start.h + dy);
  const rect = { x: corner.endsWith("w") ? right - w : start.x, y: corner.startsWith("n") ? bottom - h : start.y, w, h };

  const box = { x0: rect.x + FRAME_PAD, x1: rect.x + rect.w - FRAME_PAD, y0: rect.y + header, y1: rect.y + rect.h - FRAME_PAD };
  const push = (lo: number, size: number, min: number, max: number) =>
    lo < min ? min - lo : lo + size > max ? max - (lo + size) : 0;
  const moves = new Map<string, { dx: number; dy: number }>();
  for (const c of children) {
    const m = { dx: push(c.x, c.w, box.x0, box.x1), dy: push(c.y, c.h, box.y0, box.y1) };
    if (!m.dx && !m.dy) continue;
    for (const d of withDescendants(state, [c.id])) moves.set(d, m);
  }
  return { rect, moves };
}
