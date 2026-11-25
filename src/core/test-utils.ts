import { z } from "zod";
import { BoardElement } from "./board/BoardElement";
import type { ElementRecord } from "./board/records";
import { newProjectRecords } from "./board/factory";
import { CommandBus, createCommandRegistry, createProject, memoryHost } from "./commands";
import { emptyDocState } from "./state";

/** Minimal element type for core tests (real types live in src/elements). */
export class TestNote extends BoardElement<{ text: string }> {
  readonly type = "test-note";
  readonly label = "Test note";
  readonly contentSchema = z.object({ text: z.string() });
  readonly defaultSize = { w: 200, h: 120 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent() {
    return { text: "" };
  }
  toAIContext(el: ElementRecord<{ text: string }>) {
    return el.content.text;
  }
  plainText(el: ElementRecord<{ text: string }>) {
    return el.content.text;
  }
}

export const NOW = "2026-01-01T00:00:00.000Z";

export function setupBus() {
  const note = new TestNote();
  const registry = createCommandRegistry((t) => (t === note.type ? (note as BoardElement<unknown>) : undefined));
  const bus = new CommandBus(memoryHost(emptyDocState()), registry, { clock: () => NOW });
  const { project, rootBoard } = newProjectRecords({ title: "Test", now: NOW });
  bus.dispatch(createProject({ project, rootBoard }), { history: false });
  const makeNote = (x: number, y: number, text = "") =>
    note.create({ projectId: project.id, boardId: rootBoard.id, x, y, content: { text }, now: NOW });
  return { bus, note, project, board: rootBoard, makeNote };
}
