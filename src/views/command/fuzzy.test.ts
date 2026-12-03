import { describe, expect, it } from "vitest";
import { fuzzyFilter, fuzzyScore } from "./fuzzy";

describe("fuzzy", () => {
  it("matches subsequences only", () => {
    expect(fuzzyScore("nte", "Create note")).not.toBeNull();
    expect(fuzzyScore("xyz", "Create note")).toBeNull();
  });

  it("ranks contiguous and word-start matches first", () => {
    const items = ["Create checklist", "Create note", "Go to 01 · Story & look", "Zoom to fit"];
    expect(fuzzyFilter(items, "note", (s) => s)[0]).toBe("Create note");
    expect(fuzzyFilter(items, "look", (s) => s)[0]).toBe("Go to 01 · Story & look");
    expect(fuzzyFilter(items, "", (s) => s)).toEqual(items);
  });
});
