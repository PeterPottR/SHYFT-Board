import { describe, expect, it } from "vitest";
import { ChecklistContent, checklistItems } from "./model";

describe("checklist", () => {
  it("one item per non-empty line, tick state kept by line position", () => {
    const c = ChecklistContent.parse({ text: "Batteries\n\nND filters\nSlider", done: [true, false, false, true] });
    expect(checklistItems(c)).toEqual([
      { text: "Batteries", done: true },
      { text: "ND filters", done: false },
      { text: "Slider", done: true },
    ]);
  });
  it("missing done entries default to unticked", () => {
    expect(checklistItems({ text: "a\nb", done: [] }).map((i) => i.done)).toEqual([false, false]);
  });
});
