import type { ComponentType } from "react";
import { ElementRegistry } from "@/core/board/ElementRegistry";
import type { ElementRecord } from "@/core/board/records";
import type { Lod } from "@/canvas/runtime";

export interface ElementRenderProps<TContent = unknown> {
  element: ElementRecord<TContent>;
  /** Level of detail from the camera zoom; low = skeleton rendering for big boards. */
  lod: Lod;
  editing: boolean;
}

export interface ElementInspectorProps<TContent = unknown> {
  element: ElementRecord<TContent>;
}

/** UI half of an element type: how it renders on the canvas and in the inspector. */
export interface ElementView {
  Render: ComponentType<ElementRenderProps>;
  Inspector?: ComponentType<ElementInspectorProps>;
  /** Single-key shortcut shown in the toolbar. */
  shortcut?: string;
  /** Shown in the bottom toolbar (in this order). */
  toolbar?: { order: number; icon: string };
  /** Card chrome: rounded card background + shadow (false for headings / sections that draw their own). */
  card: boolean;
}

/** The app's element registry; `src/elements/index.ts` registers every type. */
export const elementRegistry = new ElementRegistry<ElementView>();
