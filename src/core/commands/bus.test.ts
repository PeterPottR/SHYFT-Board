import { describe, expect, it, vi } from "vitest";
import { createConnector, elementCommands, CommandError } from ".";
import { setupBus, NOW } from "../test-utils";

const el = elementCommands(() => undefined);

describe("CommandBus", () => {
  it("applies a command and records one undo step", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(0, 0, "hello");
    bus.dispatch(el.createElements({ elements: [a] }));
    expect(bus.state.elements[a.id].content).toEqual({ text: "hello" });
    expect(bus.history.canUndo).toBe(true);
    expect(bus.history.undoLabel).toBe("Add test-note");
  });

  it("undo and redo restore exact states", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(0, 0);
    bus.dispatch(el.createElements({ elements: [a] }));
    const afterCreate = bus.state;
    bus.dispatch(el.moveElements({ moves: [{ id: a.id, x: 50, y: 60 }] }));
    expect(bus.state.elements[a.id]).toMatchObject({ x: 50, y: 60 });

    bus.undo();
    expect(bus.state.elements[a.id]).toEqual(afterCreate.elements[a.id]);
    bus.undo();
    expect(bus.state.elements[a.id]).toBeUndefined();
    expect(bus.history.canUndo).toBe(false);

    bus.redo();
    bus.redo();
    expect(bus.state.elements[a.id]).toMatchObject({ x: 50, y: 60 });
    expect(bus.history.canRedo).toBe(false);
  });

  it("a new dispatch clears the redo stack", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(0, 0);
    bus.dispatch(el.createElements({ elements: [a] }));
    bus.undo();
    bus.dispatch(el.createElements({ elements: [makeNote(1, 1)] }));
    expect(bus.history.canRedo).toBe(false);
  });

  it("applies a batch atomically and undoes it as one step", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(0, 0);
    const b = makeNote(300, 0);
    bus.dispatch([el.createElements({ elements: [a, b] }), el.moveElements({ moves: [{ id: a.id, x: 10, y: 10 }] })], {
      label: "AI: add scene cards",
      actor: "ai",
    });
    expect(Object.keys(bus.state.elements)).toHaveLength(2);
    bus.undo();
    expect(Object.keys(bus.state.elements)).toHaveLength(0);
  });

  it("rejects the whole batch when one command fails, leaving state untouched", () => {
    const { bus, makeNote } = setupBus();
    const before = bus.state;
    const a = makeNote(0, 0);
    expect(() =>
      bus.dispatch([el.createElements({ elements: [a] }), el.moveElements({ moves: [{ id: "missing", x: 0, y: 0 }] })]),
    ).toThrow(CommandError);
    expect(bus.state).toBe(before);
    expect(bus.history.canUndo).toBe(false);
  });

  it("validates payloads before applying (trust boundary for AI/MCP)", () => {
    const { bus } = setupBus();
    expect(() => bus.dispatch({ type: "element/move", payload: { moves: [{ id: 1 }] } })).toThrow(/Invalid payload/);
    expect(() => bus.dispatch({ type: "nope", payload: {} })).toThrow(/Unknown command/);
  });

  it("merges consecutive edits with the same mergeKey into one undo step", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(0, 0);
    bus.dispatch(el.createElements({ elements: [a] }));
    for (const x of [1, 2, 3]) bus.dispatch(el.moveElements({ moves: [{ id: a.id, x, y: 0 }] }), { mergeKey: `drag:${a.id}` });
    expect(bus.state.elements[a.id].x).toBe(3);
    bus.undo();
    expect(bus.state.elements[a.id].x).toBe(0);
  });

  it("skips no-op dispatches", () => {
    const { bus, makeNote } = setupBus();
    const a = makeNote(5, 5);
    bus.dispatch(el.createElements({ elements: [a] }));
    const listener = vi.fn();
    bus.subscribe(listener);
    expect(bus.dispatch(el.moveElements({ moves: [{ id: a.id, x: 5, y: 5 }] }))).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("emits change events with patches for persistence", () => {
    const { bus, makeNote } = setupBus();
    const listener = vi.fn();
    bus.subscribe(listener);
    const a = makeNote(0, 0);
    bus.dispatch(el.createElements({ elements: [a] }), { actor: "ai" });
    bus.undo();
    expect(listener.mock.calls.map(([e]) => e.kind)).toEqual(["dispatch", "undo"]);
    expect(listener.mock.calls[0][0]).toMatchObject({ actor: "ai", at: NOW });
    expect(listener.mock.calls[0][0].patches[0].path).toEqual(["elements", a.id]);
  });
});

describe("element commands", () => {
  it("delete cascades connectors and detaches children", () => {
    const { bus, makeNote, project, board } = setupBus();
    const a = makeNote(0, 0);
    const b = makeNote(300, 0);
    const child = { ...makeNote(0, 200), parentId: a.id };
    bus.dispatch(el.createElements({ elements: [a, b, child] }));
    bus.dispatch(
      createConnector({
        connector: {
          id: "con_1",
          projectId: project.id,
          boardId: board.id,
          fromId: a.id,
          toId: b.id,
          style: "solid",
          curved: true,
          label: "",
          createdBy: "user",
          createdAt: NOW,
          updatedAt: NOW,
        },
      }),
    );
    bus.dispatch(el.deleteElements({ ids: [a.id] }));
    expect(bus.state.connectors.con_1).toBeUndefined();
    expect(bus.state.elements[child.id].parentId).toBeNull();
    bus.undo();
    expect(bus.state.connectors.con_1).toBeDefined();
    expect(bus.state.elements[child.id].parentId).toBe(a.id);
  });

  it("validates content with the element type and flips AI items to user on edit", () => {
    const { bus, makeNote } = setupBus();
    const a = { ...makeNote(0, 0), createdBy: "ai" as const };
    bus.dispatch(el.createElements({ elements: [a] }), { actor: "ai" });
    expect(() => bus.dispatch(el.updateContent({ id: a.id, content: { text: 42 } }))).toThrow(/Invalid test-note content/);
    bus.dispatch(el.updateContent({ id: a.id, content: { text: "edited" } }));
    expect(bus.state.elements[a.id]).toMatchObject({ content: { text: "edited" }, createdBy: "user" });
  });

  it("locked elements do not move", () => {
    const { bus, makeNote } = setupBus();
    const a = { ...makeNote(0, 0), locked: true };
    bus.dispatch(el.createElements({ elements: [a] }));
    expect(bus.dispatch(el.moveElements({ moves: [{ id: a.id, x: 9, y: 9 }] }))).toBeNull();
  });
});
