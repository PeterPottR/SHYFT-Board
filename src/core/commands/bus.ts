import { applyPatches, enablePatches, produceWithPatches, type Patch } from "immer";
import type { Actor } from "../board/records";
import { systemClock, type Clock } from "../ids";
import type { DocState } from "../state";
import { History } from "./history";
import type { CommandRegistry } from "./registry";
import type { ChangeEvent, ChangeKind, Command, DispatchOptions } from "./types";

enablePatches();

/** Where the document state lives (a Zustand store in the app, a plain variable in tests and the MCP server). */
export interface StateHost {
  get(): DocState;
  set(next: DocState): void;
}

export function memoryHost(initial: DocState): StateHost {
  let state = initial;
  return { get: () => state, set: (s) => (state = s) };
}

export type ChangeListener = (event: ChangeEvent) => void;

/**
 * The single write path for the document. Validates, applies atomically (all commands of a dispatch or none),
 * records undo history and notifies listeners (autosave, audit log, views).
 */
export class CommandBus {
  readonly history: History;
  private readonly listeners = new Set<ChangeListener>();

  constructor(
    private readonly host: StateHost,
    private readonly registry: CommandRegistry,
    options: { history?: History; clock?: Clock } = {},
  ) {
    this.history = options.history ?? new History();
    this.clock = options.clock ?? systemClock;
  }

  private readonly clock: Clock;

  get state(): DocState {
    return this.host.get();
  }

  dispatch(input: Command | readonly Command[], options: DispatchOptions = {}): ChangeEvent | null {
    const commands = Array.isArray(input) ? (input as readonly Command[]) : [input as Command];
    if (commands.length === 0) return null;
    const actor: Actor = options.actor ?? "user";
    const now = this.clock();

    // Validate everything before touching state, so a bad AI/MCP batch is rejected whole.
    const prepared = commands.map((c) => {
      const def = this.registry.get(c.type);
      return { command: { type: c.type, payload: def.validate(c.payload) }, def };
    });

    const [next, patches, inversePatches] = produceWithPatches(this.host.get(), (draft) => {
      for (const { command, def } of prepared) def.apply(draft, command.payload, { now, actor });
    });
    if (patches.length === 0) return null;

    this.host.set(next);
    const label = options.label ?? prepared[0].def.label(prepared[0].command.payload);
    const applied = prepared.map((p) => p.command);
    if (options.history !== false) {
      this.history.push({
        label,
        actor,
        commands: [...applied],
        patches,
        inversePatches,
        mergeKey: options.mergeKey,
        at: Date.now(),
      });
    }
    return this.emit("dispatch", label, actor, applied, patches, now);
  }

  undo(): ChangeEvent | null {
    const entry = this.history.takeUndo();
    if (!entry) return null;
    return this.applyHistory("undo", entry.label, entry.actor, entry.inversePatches);
  }

  redo(): ChangeEvent | null {
    const entry = this.history.takeRedo();
    if (!entry) return null;
    return this.applyHistory("redo", entry.label, entry.actor, entry.patches);
  }

  /** Swaps the whole document (initial load, project switch). Clears history. */
  replaceState(state: DocState): void {
    this.host.set(state);
    this.history.clear();
    this.emit("replace", "Load", "user", [], [], this.clock());
  }

  /**
   * Applies records that changed on another device. Bypasses commands and history (the other device already
   * validated and recorded them); listeners see kind "remote" so autosave does not write them back.
   */
  applyRemote(mutate: (draft: DocState) => void): ChangeEvent | null {
    const [next, patches] = produceWithPatches(this.host.get(), mutate);
    if (patches.length === 0) return null;
    this.host.set(next);
    return this.emit("remote", "Sync", "user", [], patches, this.clock());
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private applyHistory(kind: ChangeKind, label: string, actor: Actor, patches: Patch[]): ChangeEvent {
    this.host.set(applyPatches(this.host.get(), patches));
    return this.emit(kind, label, actor, [], patches, this.clock());
  }

  private emit(
    kind: ChangeKind,
    label: string,
    actor: Actor,
    commands: readonly Command[],
    patches: readonly Patch[],
    at: string,
  ): ChangeEvent {
    const event: ChangeEvent = { kind, label, actor, commands, patches, at };
    for (const l of this.listeners) l(event);
    return event;
  }
}
