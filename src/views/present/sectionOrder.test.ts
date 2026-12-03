import { describe, expect, it } from "vitest";
import type { ElementRecord } from "@/core/board/records";
import { buildSlides, focusSection, readingOrder } from "./sectionOrder";

const r = (id: string, x: number, y: number, w = 400, h = 300) => ({ id, x, y, w, h });
const el = (id: string, type: string, x: number, y: number, w = 400, h = 300, parentId: string | null = null) =>
  ({ id, type, x, y, w, h, parentId, content: { title: id, text: id } }) as unknown as ElementRecord;
const text = (e: ElementRecord) => e.id;

describe("readingOrder", () => {
  it("returns a jittered 2×2 grid in row-major order", () => {
    const grid = [r("d", 520, 340), r("a", 10, -20), r("c", -15, 300), r("b", 480, 25)];
    expect(readingOrder(grid).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("buildSlides", () => {
  it("uses top-level sections, ignoring nested ones", () => {
    const slides = buildSlides([el("s2", "section", 600, 0), el("s1", "section", 0, 0), el("in", "section", 10, 10, 50, 50, "s1")], text);
    expect(slides.map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("falls back to heading clusters, then to one slide", () => {
    const slides = buildSlides(
      [el("h1", "heading", 0, 0, 400, 40), el("n1", "note", 0, 60, 200, 100), el("h2", "heading", 0, 300, 400, 40), el("n2", "note", 50, 400)],
      text,
    );
    expect(slides.map((s) => [s.id, s.rect.h])).toEqual([
      ["h1", 160],
      ["h2", 400],
    ]);
    expect(buildSlides([el("n", "note", 5, 5, 10, 10)], text)).toEqual([{ id: "all", title: "Board", rect: { x: 5, y: 5, w: 10, h: 10 } }]);
  });
});

describe("focusSection", () => {
  const s1 = el("s1", "section", 0, 0, 800, 500);
  const s2 = el("s2", "section", 1000, 0, 800, 500);
  const n = el("n", "note", 1040, 80, 200, 100, "s2");
  const map = { s1, s2, n };
  const ids = ["s1", "s2", "n"];
  it("prefers the selection's section, then the one under the centre, then the nearest", () => {
    expect(focusSection(map, ids, ["n"], { x: 0, y: 0 })?.id).toBe("s2");
    expect(focusSection(map, ids, [], { x: 400, y: 200 })?.id).toBe("s1");
    expect(focusSection(map, ids, [], { x: 1900, y: 250 })?.id).toBe("s2");
    expect(focusSection({ n: { ...n, parentId: null } as ElementRecord }, ["n"], [], { x: 0, y: 0 })).toBeNull();
  });
});
