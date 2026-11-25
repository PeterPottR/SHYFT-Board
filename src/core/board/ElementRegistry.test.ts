import { describe, expect, it } from "vitest";
import { TestNote, NOW } from "../test-utils";
import { ElementRegistry } from "./ElementRegistry";

describe("ElementRegistry / BoardElement", () => {
  it("registers a type with its view and resolves handlers", () => {
    const reg = new ElementRegistry<{ name: string }>().register(new TestNote(), { name: "NoteView" });
    expect(reg.get("test-note").view.name).toBe("NoteView");
    expect(reg.handlerFor({ type: "test-note" }).label).toBe("Test note");
    expect(() => reg.get("missing")).toThrow(/Unknown element type/);
    expect(() => reg.register(new TestNote(), { name: "dup" })).toThrow(/twice/);
  });

  it("creates records with defaults and validates on deserialize", () => {
    const note = new TestNote();
    const rec = note.create({ projectId: "p", boardId: "b", x: 1, y: 2, now: NOW });
    expect(rec).toMatchObject({ type: "test-note", w: 200, h: 120, content: { text: "" }, createdBy: "user", parentId: null });
    expect(note.deserialize(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
    expect(() => note.deserialize({ ...rec, content: { text: 1 } })).toThrow();
    expect(() => note.deserialize({ ...rec, type: "image" })).toThrow(/Expected element type/);
  });
});
