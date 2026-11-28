import { describe, expect, it } from "vitest";
import { elementCommands } from "@/core/commands";
import { emptyDocState } from "@/core/state";
import { setupBus } from "@/core/test-utils";
import { Autosaver } from "../autosave";
import { MemoryRepository } from "../memory-repository";
import { applyRemoteRows } from "./remote";

const el = elementCommands(() => undefined);

describe("remote sync", () => {
  it("applies valid rows, deletes soft-deleted ones and skips invalid records", () => {
    const { makeNote } = setupBus();
    const a = makeNote(0, 0, "from phone");
    const draft = emptyDocState();
    draft.elements.gone = { ...a, id: "gone" };
    const n = applyRemoteRows(draft, [
      { collection: "elements", id: a.id, data: a, deleted: false },
      { collection: "elements", id: "gone", data: {}, deleted: true },
      { collection: "elements", id: "bad", data: { id: "bad", x: "nope" }, deleted: false },
      { collection: "nonsense", id: "x", data: {}, deleted: false },
    ]);
    expect(n).toBe(2);
    expect(draft.elements[a.id]).toEqual(a);
    expect(draft.elements.gone).toBeUndefined();
    expect(draft.elements.bad).toBeUndefined();
  });

  it("remote changes skip undo history and are not saved back", async () => {
    const { bus, makeNote } = setupBus();
    const repo = new MemoryRepository();
    const saved: unknown[] = [];
    const save = repo.saveChanges.bind(repo);
    repo.saveChanges = (c) => (saved.push(c), save(c));
    const autosaver = new Autosaver(bus, repo, 0);
    const local = makeNote(0, 0, "local");
    bus.dispatch(el.createElements({ elements: [local] }));
    await autosaver.flush();
    saved.length = 0;

    const remote = makeNote(10, 10, "remote");
    const event = bus.applyRemote(
      (d) => void applyRemoteRows(d, [{ collection: "elements", id: remote.id, data: remote, deleted: false }]),
    );
    expect(event?.kind).toBe("remote");
    expect(bus.state.elements[remote.id]).toEqual(remote);
    await autosaver.flush();
    expect(saved).toHaveLength(0);

    bus.undo(); // undoes the local create only
    expect(bus.state.elements[local.id]).toBeUndefined();
    expect(bus.state.elements[remote.id]).toBeDefined();
  });
});
