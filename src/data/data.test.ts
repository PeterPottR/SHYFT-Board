import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { elementCommands } from "@/core/commands";
import { setupBus } from "@/core/test-utils";
import { Autosaver } from "./autosave";
import { IndexedDbRepository } from "./indexeddb-repository";
import { MemoryRepository } from "./memory-repository";
import type { ProjectRepository } from "./repository";

const el = elementCommands(() => undefined);

for (const [name, make] of [
  ["memory", () => new MemoryRepository()],
  ["indexeddb", () => new IndexedDbRepository(`test-${Math.random()}`)],
] as const) {
  describe(`Autosaver + ${name} repository`, () => {
    it("persists only touched records, deletes removed ones, and round-trips a project", async () => {
      const repo: ProjectRepository = make();
      const { bus, makeNote, project } = setupBus();
      const saver = new Autosaver(bus, repo, 5);
      saver.markAllDirty();
      await saver.flush();

      const a = makeNote(0, 0, "a");
      const b = makeNote(10, 0, "b");
      bus.dispatch(el.createElements({ elements: [a, b] }));
      bus.dispatch(el.deleteElements({ ids: [b.id] }));
      bus.dispatch(el.moveElements({ moves: [{ id: a.id, x: 99, y: 1 }] }));
      await saver.flush();

      const loaded = await repo.loadProject(project.id);
      expect(loaded?.projects[project.id].title).toBe("Test");
      expect(Object.keys(loaded?.elements ?? {})).toEqual([a.id]);
      expect(loaded?.elements[a.id]).toMatchObject({ x: 99, content: { text: "a" } });
      expect(await repo.listProjects()).toHaveLength(1);

      bus.undo(); // move back
      await saver.flush();
      expect((await repo.loadProject(project.id))?.elements[a.id].x).toBe(0);

      await repo.deleteProject(project.id);
      expect(await repo.loadProject(project.id)).toBeNull();
      saver.dispose();
    });
  });
}

describe("Autosaver failure handling", () => {
  it("keeps changes dirty and retries after a failed write", async () => {
    const inner = new MemoryRepository();
    let fail = true;
    const repo: ProjectRepository = {
      listProjects: () => inner.listProjects(),
      loadProject: (id) => inner.loadProject(id),
      deleteProject: (id) => inner.deleteProject(id),
      saveChanges: (c) => (fail ? Promise.reject(new Error("offline")) : inner.saveChanges(c)),
    };
    const { bus, project } = setupBus();
    const saver = new Autosaver(bus, repo, 5);
    const statuses: string[] = [];
    saver.onStatus((s) => statuses.push(s));
    saver.markAllDirty();
    await saver.flush();
    expect(statuses.at(-1)).toBe("error");
    fail = false;
    await saver.flush();
    expect(statuses.at(-1)).toBe("saved");
    expect(await inner.loadProject(project.id)).not.toBeNull();
    saver.dispose();
  });
});
