import type { z } from "zod";
import { newId } from "../ids";
import { ElementRecord, type Actor, type ColorTag } from "./records";

export interface ElementCapabilities {
  resizable: boolean;
  /** Keep the aspect ratio while resizing (images, swatches). */
  aspectLocked: boolean;
  connectable: boolean;
  /** Columns and sections own children via `parentId`. */
  containsChildren: boolean;
  /** How a container places children: sections keep free positions, columns stack them. */
  childLayout?: "free" | "stack";
  /** Free containers: height of the title band at the top; children are kept below it when the frame is resized. */
  headerHeight?: number;
  /** Double-click enters text editing. */
  editableText: boolean;
}

export interface Size {
  w: number;
  h: number;
}

/** Helpers handed to `toAIContext`, so element types can cite each other by stable short refs. */
export interface AIContextHelpers {
  ref(elementId: string): string;
}

export interface CreateElementInit<TContent> {
  projectId: string;
  boardId: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  z?: number;
  parentId?: string | null;
  color?: ColorTag;
  content?: Partial<TContent>;
  createdBy?: Actor;
  now: string;
  id?: string;
}

/**
 * Stateless handler for one element type (flyweight). Records stay plain data in the store; everything
 * type-specific (defaults, validation, AI view) lives here. UI parts (renderer, inspector) are attached
 * when the type is registered in the app's ElementRegistry, keeping `core/` framework-agnostic.
 */
export abstract class BoardElement<TContent> {
  abstract readonly type: string;
  abstract readonly label: string;
  abstract readonly contentSchema: z.ZodType<TContent>;
  abstract readonly defaultSize: Size;
  abstract readonly capabilities: ElementCapabilities;

  abstract defaultContent(): TContent;

  /** How the AI sees this element: one compact line or short block, no layout noise. */
  abstract toAIContext(element: ElementRecord<TContent>, helpers: AIContextHelpers): string;

  /** Plain-text projection for search, outline and the command palette. */
  abstract plainText(element: ElementRecord<TContent>): string;

  create(init: CreateElementInit<TContent>): ElementRecord<TContent> {
    const content = this.contentSchema.parse({ ...this.defaultContent(), ...init.content });
    return {
      id: init.id ?? newId("element"),
      projectId: init.projectId,
      boardId: init.boardId,
      type: this.type,
      x: init.x,
      y: init.y,
      w: init.w ?? this.defaultSize.w,
      h: init.h ?? this.defaultSize.h,
      z: init.z ?? 0,
      rotation: 0,
      parentId: init.parentId ?? null,
      color: init.color ?? "none",
      locked: false,
      content,
      createdBy: init.createdBy ?? "user",
      createdAt: init.now,
      updatedAt: init.now,
    };
  }

  /** Persisted form. Override to version or strip transient fields. */
  serialize(element: ElementRecord<TContent>): ElementRecord<TContent> {
    return element;
  }

  /** Validates an untrusted record (DB row, import, AI output). Throws on invalid data. */
  deserialize(raw: unknown): ElementRecord<TContent> {
    const base = ElementRecord.parse(raw);
    if (base.type !== this.type) throw new Error(`Expected element type "${this.type}", got "${base.type}"`);
    return { ...base, content: this.contentSchema.parse(base.content) };
  }

  validateContent(content: unknown): TContent {
    return this.contentSchema.parse(content);
  }

  // ---- stack containers (columns) override these ----

  /** Ordered child ids of a stack container. */
  childOrder(_container: ElementRecord<TContent>): string[] {
    return [];
  }

  /** Content with a new child order (returned, not mutated). */
  withChildOrder(container: ElementRecord<TContent>, _childIds: string[]): TContent {
    return container.content;
  }

  /** Positions of stacked children and the resulting container height. */
  layoutStack(container: ElementRecord<TContent>, children: readonly ElementRecord[]): StackLayout {
    return { height: container.h, positions: children.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w })) };
  }
}

export interface StackLayout {
  height: number;
  positions: { id: string; x: number; y: number; w: number }[];
}
