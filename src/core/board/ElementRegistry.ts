import type { BoardElement } from "./BoardElement";
import type { ElementRecord } from "./records";

export interface RegisteredElement<TView> {
  readonly handler: BoardElement<unknown>;
  readonly view: TView;
}

/**
 * Element type registry. `TView` is supplied by the UI layer (renderer + inspector components);
 * core code only touches `handler`. Adding a type = one `register()` call, no canvas changes.
 */
export class ElementRegistry<TView> {
  private readonly types = new Map<string, RegisteredElement<TView>>();

  register<TContent>(handler: BoardElement<TContent>, view: TView): this {
    if (this.types.has(handler.type)) throw new Error(`Element type "${handler.type}" registered twice`);
    this.types.set(handler.type, { handler: handler as BoardElement<unknown>, view });
    return this;
  }

  get(type: string): RegisteredElement<TView> {
    const t = this.types.get(type);
    if (!t) throw new Error(`Unknown element type "${type}"`);
    return t;
  }

  find(type: string): RegisteredElement<TView> | undefined {
    return this.types.get(type);
  }

  handlerFor(element: Pick<ElementRecord, "type">): BoardElement<unknown> {
    return this.get(element.type).handler;
  }

  list(): RegisteredElement<TView>[] {
    return [...this.types.values()];
  }
}
