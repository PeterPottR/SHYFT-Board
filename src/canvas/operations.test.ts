import { describe, expect, it } from "vitest";
import type { BoardElement } from "@/core/board/BoardElement";
import { CommandBus, createCommandRegistry, createProject, memoryHost } from "@/core/commands";
import { newProjectRecords } from "@/core/board/factory";
import { emptyDocState } from "@/core/state";
import { ColumnElement } from "@/elements/column/model";
import { NoteElement } from "@/elements/note/model";
import { SectionElement } from "@/elements/section/model";
import { applyMove, planChanges, withDescendants } from "./operations";

const NOW = "2026-01-01T00:00:00.000Z";
const types = [new NoteElement(), new ColumnElement(), new SectionElement()] as BoardElement<unknown>[];
const lookup = (t: string) => types.find((h) => h.type === t);

function setup() {
  const bus = new CommandBus(memoryHost(emptyDocState()), createCommandRegistry(lookup), { clock: () => NOW });
  const { project, rootBoard } = newProjectRecords({ title: "T", now: NOW });
  bus.dispatch(createProject({ project, rootBoard }), { history: false });
  const base = { projectId: project.id, boardId: rootBoard.id, now: NOW };
  const note = (x: number, y: number) => types[0].create({ ...base, x, y });
  const column = types[1].create({ ...base, x: 1000, y: 0 });
  const section = types[2].create({ ...base, x: -500, y: -500, w: 400, h: 400 });
  return { bus, note, column, section };
}

describe("board operations", () => {
  it("drops cards into a column, re-flows it, and undoes as one step", () => {
    const { bus, note, column } = setup();
    const a = note(0, 0);
    const b = note(0, 300);
    bus.dispatch(planChanges(bus.state, (d) => void Object.assign(d.elements, { [a.id]: a, [b.id]: b, [column.id]: column })));
    const cmds = planChanges(bus.state, (d) =>
      applyMove(d, lookup, { ids: [a.id], dx: 1000, dy: 0, dropTarget: { containerId: column.id, index: 0 } }),
    );
    bus.dispatch(cmds, { label: "Move" });
    bus.dispatch(
      planChanges(bus.state, (d) =>
        applyMove(d, lookup, { ids: [b.id], dx: 1000, dy: -300, dropTarget: { containerId: column.id, index: 0 } }),
      ),
    );
    const s = bus.state;
    expect((s.elements[column.id].content as { childIds: string[] }).childIds).toEqual([b.id, a.id]);
    expect(s.elements[b.id]).toMatchObject({ parentId: column.id, x: 1012, y: 44, w: 276 });
    expect(s.elements[a.id].y).toBe(44 + s.elements[b.id].h + 10);
    expect(s.elements[column.id].h).toBeGreaterThan(300);

    bus.undo();
    expect((bus.state.elements[column.id].content as { childIds: string[] }).childIds).toEqual([a.id]);
  });

  it("dragging a card out of a column detaches it and re-flows the column", () => {
    const { bus, note, column } = setup();
    const a = note(0, 0);
    bus.dispatch(planChanges(bus.state, (d) => void Object.assign(d.elements, { [a.id]: a, [column.id]: column })));
    bus.dispatch(
      planChanges(bus.state, (d) =>
        applyMove(d, lookup, { ids: [a.id], dx: 1000, dy: 0, dropTarget: { containerId: column.id, index: 0 } }),
      ),
    );
    bus.dispatch(planChanges(bus.state, (d) => applyMove(d, lookup, { ids: [a.id], dx: -2000, dy: 0, dropTarget: null })));
    expect(bus.state.elements[a.id].parentId).toBeNull();
    expect((bus.state.elements[column.id].content as { childIds: string[] }).childIds).toEqual([]);
  });

  it("assigns section membership by centre and moves children with the section", () => {
    const { bus, note, section } = setup();
    const a = note(0, 0);
    bus.dispatch(planChanges(bus.state, (d) => void Object.assign(d.elements, { [a.id]: a, [section.id]: section })));
    bus.dispatch(planChanges(bus.state, (d) => applyMove(d, lookup, { ids: [a.id], dx: -400, dy: -400, dropTarget: null })));
    expect(bus.state.elements[a.id].parentId).toBe(section.id);
    expect(withDescendants(bus.state, [section.id])).toEqual(new Set([section.id, a.id]));
    bus.dispatch(planChanges(bus.state, (d) => applyMove(d, lookup, { ids: [section.id], dx: 50, dy: 0, dropTarget: null })));
    expect(bus.state.elements[a.id].x).toBe(-350);
  });
});
