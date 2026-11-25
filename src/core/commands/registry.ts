import type { Draft } from "immer";
import type { DocState } from "../state";
import { CommandError, type Command, type CommandContext, type CommandDefinition } from "./types";

/** Type-erased definition stored in the registry; payloads are parsed by the definition's own schema. */
interface RegisteredCommand {
  readonly type: string;
  label(payload: unknown): string;
  apply(draft: Draft<DocState>, payload: unknown, ctx: CommandContext): void;
  validate(payload: unknown): unknown;
}

export interface CommandFactory<P> extends CommandDefinition<P> {
  (payload: P): Command<P>;
}

/** Declares a command and returns a typed factory: `moveElements({ moves })` → `{ type, payload }`. */
export function defineCommand<P>(def: CommandDefinition<P>): CommandFactory<P> {
  const factory = ((payload: P) => ({ type: def.type, payload })) as CommandFactory<P>;
  return Object.assign(factory, def);
}

export class CommandRegistry {
  private readonly defs = new Map<string, RegisteredCommand>();

  register(...defs: CommandDefinition<unknown>[]): this {
    for (const def of defs) {
      if (this.defs.has(def.type)) throw new Error(`Command "${def.type}" registered twice`);
      this.defs.set(def.type, {
        type: def.type,
        validate: (p) => {
          const r = def.schema.safeParse(p);
          if (!r.success) throw new CommandError(`Invalid payload for ${def.type}: ${r.error.message}`, def.type);
          return r.data;
        },
        label: (p) => def.label(p),
        apply: (d, p, c) => def.apply(d, p, c),
      });
    }
    return this;
  }

  get(type: string): RegisteredCommand {
    const def = this.defs.get(type);
    if (!def) throw new CommandError(`Unknown command "${type}"`, type);
    return def;
  }

  has(type: string): boolean {
    return this.defs.has(type);
  }
}
