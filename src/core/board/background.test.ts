import { describe, expect, it } from "vitest";
import { ProjectRecord, type ProjectBackground } from "./records";
import { updateProject } from "../commands";
import { setupBus } from "../test-utils";

const bg: ProjectBackground = {
  source: "asset",
  assetId: "ast_a",
  thumbId: "ast_t",
  blur: 6,
  dim: 0.55,
  saturation: 0.9,
  libraryId: "studio-charcoal",
};

describe("project background", () => {
  it("old project records without `background` still validate", () => {
    const { project } = setupBus();
    const legacy: Record<string, unknown> = { ...project };
    delete legacy.background;
    expect(ProjectRecord.safeParse(legacy).success).toBe(true);
    expect(ProjectRecord.safeParse({ ...legacy, background: null }).success).toBe(true);
    expect(ProjectRecord.safeParse({ ...legacy, background: { ...bg, dim: 2 } }).success).toBe(false);
  });

  it("updateProject sets and clears it, and merged slider moves undo as one step", () => {
    const { bus, project } = setupBus();
    bus.dispatch(updateProject({ id: project.id, patch: { background: bg } }));
    expect(bus.state.projects[project.id].background).toEqual(bg);

    const mergeKey = `bg:${project.id}`;
    bus.dispatch(updateProject({ id: project.id, patch: { background: { ...bg, dim: 0.6 } } }), { mergeKey });
    bus.dispatch(updateProject({ id: project.id, patch: { background: { ...bg, dim: 0.7 } } }), { mergeKey });
    bus.undo();
    expect(bus.state.projects[project.id].background?.dim).toBe(0.55);

    bus.dispatch(updateProject({ id: project.id, patch: { background: null } }));
    expect(bus.state.projects[project.id].background).toBeNull();
    bus.undo();
    expect(bus.state.projects[project.id].background).toEqual(bg);
  });
});
