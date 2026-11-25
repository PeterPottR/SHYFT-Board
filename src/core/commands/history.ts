import type { Patch } from "immer";
import type { Actor } from "../board/records";
import type { Command } from "./types";

export interface HistoryEntry {
  label: string;
  actor: Actor;
  commands: Command[];
  patches: Patch[];
  inversePatches: Patch[];
  mergeKey?: string;
  at: number;
}

/** Undo/redo stacks of Immer patch pairs. Commands never need hand-written inverses. */
export class History {
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];

  constructor(
    private readonly limit = 500,
    private readonly mergeWindowMs = 1200,
  ) {}

  push(entry: HistoryEntry): void {
    const last = this.past.at(-1);
    if (entry.mergeKey && last?.mergeKey === entry.mergeKey && entry.at - last.at <= this.mergeWindowMs) {
      last.patches.push(...entry.patches);
      last.inversePatches = [...entry.inversePatches, ...last.inversePatches];
      last.commands.push(...entry.commands);
      last.at = entry.at;
    } else {
      this.past.push(entry);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
  }

  takeUndo(): HistoryEntry | undefined {
    const e = this.past.pop();
    if (e) this.future.push(e);
    return e;
  }

  takeRedo(): HistoryEntry | undefined {
    const e = this.future.pop();
    if (e) this.past.push(e);
    return e;
  }

  /** Closes the current merge group so the next edit starts a new undo step. */
  seal(): void {
    const last = this.past.at(-1);
    if (last) last.mergeKey = undefined;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  get undoLabel(): string | undefined {
    return this.past.at(-1)?.label;
  }
  get redoLabel(): string | undefined {
    return this.future.at(-1)?.label;
  }
}
