import type { ComponentType } from "react";
import { ElementRegistry } from "@/core/board/ElementRegistry";
import type { ElementRecord } from "@/core/board/records";

export interface ElementRenderProps<TContent = unknown> {
  element: ElementRecord<TContent>;
  /** Current camera zoom, for level-of-detail rendering. */
  zoom: number;
  editing: boolean;
}

export interface ElementInspectorProps<TContent = unknown> {
  element: ElementRecord<TContent>;
}

/** UI half of an element type: how it renders on the canvas and in the inspector. */
export interface ElementView {
  Render: ComponentType<ElementRenderProps>;
  Inspector?: ComponentType<ElementInspectorProps>;
  /** Single-key shortcut and toolbar icon name. */
  shortcut?: string;
  icon?: string;
}

/** The app's element registry. Element folders register themselves in `src/elements/index.ts` (phase 2). */
export const elementRegistry = new ElementRegistry<ElementView>();
