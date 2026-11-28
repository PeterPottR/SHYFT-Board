import type { Draft, Patch } from "immer";
import type { z } from "zod";
import type { Actor } from "../board/records";
import type { DocState } from "../state";

/** A serializable intent. The same shape is produced by the UI, the AI proposal layer and the MCP server. */
export interface Command<P = unknown> {
  readonly type: string;
  readonly payload: P;
}

export interface CommandContext {
  readonly now: string;
  readonly actor: Actor;
}

export interface CommandDefinition<P> {
  readonly type: string;
  /** Validates payloads at the trust boundary (AI, MCP, persisted audit replays). */
  readonly schema: z.ZodType<P>;
  label(payload: P): string;
  /** Mutates the Immer draft. Must throw `CommandError` to abort; the whole dispatch is then discarded. */
  apply(draft: Draft<DocState>, payload: P, ctx: CommandContext): void;
}

export interface DispatchOptions {
  actor?: Actor;
  /** History label for a batch; defaults to the first command's label. */
  label?: string;
  /** Consecutive dispatches with the same key (within the merge window) become one undo step, e.g. typing. */
  mergeKey?: string;
  /** false = apply without an undo entry (e.g. loading, remote echo). */
  history?: boolean;
}

/** "remote" = a change synced in from another device: applied without undo history and never re-saved. */
export type ChangeKind = "dispatch" | "undo" | "redo" | "replace" | "remote";

export interface ChangeEvent {
  readonly kind: ChangeKind;
  readonly label: string;
  readonly actor: Actor;
  readonly commands: readonly Command[];
  /** Forward patches of this change; persistence derives dirty records from their paths. */
  readonly patches: readonly Patch[];
  readonly at: string;
}

export class CommandError extends Error {
  constructor(
    message: string,
    readonly commandType?: string,
  ) {
    super(message);
    this.name = "CommandError";
  }
}
