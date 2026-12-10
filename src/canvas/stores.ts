"use client";

import { create } from "zustand";
import type { ConnectorSide } from "@/core/board/records";
import type { Point, Rect } from "./geometry";
import type { Guide } from "./snapping";

interface SelectionState {
  ids: readonly string[];
  /** Same ids as a Set, so each card checks membership in O(1). */
  set: ReadonlySet<string>;
  connectorIds: ReadonlySet<string>;
  editingId: string | null;
}

const EMPTY: ReadonlySet<string> = new Set();

/** UI selection (not undoable, not persisted). */
export const useSelection = create<SelectionState>(() => ({ ids: [], set: EMPTY, connectorIds: EMPTY, editingId: null }));

export const selection = {
  get: () => useSelection.getState(),
  select(ids: readonly string[]) {
    useSelection.setState({ ids: [...ids], set: new Set(ids), connectorIds: EMPTY, editingId: null });
  },
  toggle(id: string) {
    const cur = useSelection.getState().ids;
    selection.select(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  },
  selectConnector(id: string, additive = false) {
    const cur = additive ? useSelection.getState().connectorIds : EMPTY;
    useSelection.setState({ ids: [], set: EMPTY, connectorIds: new Set([...cur, id]), editingId: null });
  },
  clear() {
    if (useSelection.getState().ids.length || useSelection.getState().connectorIds.size || useSelection.getState().editingId)
      useSelection.setState({ ids: [], set: EMPTY, connectorIds: EMPTY, editingId: null });
  },
  edit(id: string | null) {
    useSelection.setState(id ? { ids: [id], set: new Set([id]), connectorIds: EMPTY, editingId: id } : { editingId: null });
  },
};

export interface DropTarget {
  containerId: string;
  index: number;
}

interface InteractionState {
  /** Live drag offset applied to `ids` (world units). Committed as one command on pointer-up. */
  drag: { ids: ReadonlySet<string>; dx: number; dy: number } | null;
  dropTarget: DropTarget | null;
  /** Temporary vertical offsets for column siblings making room for a drop (animated). */
  shift: ReadonlyMap<string, number>;
  /** Live resize; `moves` are the cards a section's border pushes along (world units, committed with the resize). */
  resize: { id: string; rect: Rect; moves?: ReadonlyMap<string, { dx: number; dy: number }> } | null;
  /** Screen-space marquee. */
  marquee: Rect | null;
  guides: readonly Guide[];
  connectorDraft: {
    fromId: string;
    fromSide?: ConnectorSide;
    to: Point;
    targetId: string | null;
    toSide?: ConnectorSide;
  } | null;
  panning: boolean;
}

const NO_SHIFT: ReadonlyMap<string, number> = new Map();

/** Transient per-frame interaction state; only the affected cards subscribe to it. */
export const useInteraction = create<InteractionState>(() => ({
  drag: null,
  dropTarget: null,
  shift: NO_SHIFT,
  resize: null,
  marquee: null,
  guides: [],
  connectorDraft: null,
  panning: false,
}));

export function resetInteraction() {
  useInteraction.setState({
    drag: null,
    dropTarget: null,
    shift: NO_SHIFT,
    resize: null,
    marquee: null,
    guides: [],
    connectorDraft: null,
  });
}
