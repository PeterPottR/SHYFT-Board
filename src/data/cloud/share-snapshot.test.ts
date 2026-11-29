import { describe, expect, it } from "vitest";
import { newProjectRecords } from "@/core/board/factory";
import { emptyDocState } from "@/core/state";
import { setupBus } from "@/core/test-utils";
import { assetIdsIn, newShareToken, parseSnapshot, snapshotFor } from "./share-snapshot";

const NOW = "2026-01-01T00:00:00.000Z";

function twoProjects() {
  const a = newProjectRecords({ title: "Shared", now: NOW });
  const b = newProjectRecords({ title: "Private", now: NOW });
  const { makeNote } = setupBus();
  const state = emptyDocState();
  for (const r of [a, b]) {
    state.projects[r.project.id] = r.project;
    state.boards[r.rootBoard.id] = r.rootBoard;
  }
  const note = { ...makeNote(0, 0, "hello"), projectId: a.project.id, boardId: a.rootBoard.id };
  const secret = { ...makeNote(0, 0, "secret"), projectId: b.project.id, boardId: b.rootBoard.id };
  const image = { ...note, id: "img1", type: "image", content: { assetId: "ast_full", thumbId: "ast_thumb" } };
  state.elements = { [note.id]: note, [secret.id]: secret, img1: image };
  state.projects[a.project.id] = {
    ...a.project,
    background: { source: "asset", assetId: "ast_bg", thumbId: null, blur: 6, dim: 0.5, saturation: 1, libraryId: null },
  };
  return { state, a, b, note, secret };
}

describe("share snapshot", () => {
  it("contains only the shared project's records", () => {
    const { state, a, note, secret } = twoProjects();
    const snap = snapshotFor(state, a.project.id);
    expect(Object.keys(snap.projects)).toEqual([a.project.id]);
    expect(snap.elements[note.id]).toBeDefined();
    expect(snap.elements[secret.id]).toBeUndefined();
  });
  it("lists image and background assets", () => {
    const { state, a } = twoProjects();
    expect(assetIdsIn(snapshotFor(state, a.project.id)).sort()).toEqual(["ast_bg", "ast_full", "ast_thumb"]);
  });
  it("round-trips through JSON and drops malformed records", () => {
    const { state, a, note } = twoProjects();
    const json = JSON.parse(JSON.stringify(snapshotFor(state, a.project.id)));
    json.elements.bad = { id: "bad", x: "nope" };
    const back = parseSnapshot(json)!;
    expect(back.elements[note.id]).toEqual(note);
    expect(back.elements.bad).toBeUndefined();
    expect(parseSnapshot({ projects: {} })).toBeNull();
    expect(parseSnapshot("nope")).toBeNull();
  });
  it("tokens are long and URL-safe", () => {
    const t = newShareToken();
    expect(t).toMatch(/^[A-Za-z0-9]{24}$/);
    expect(newShareToken()).not.toBe(t);
  });
});
