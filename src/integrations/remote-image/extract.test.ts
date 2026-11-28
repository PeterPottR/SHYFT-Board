import { describe, expect, it } from "vitest";
import { imageUrlFromTransfer } from "./extract";

const dt = (data: Record<string, string>) => ({ getData: (t: string) => data[t] ?? "" });

describe("imageUrlFromTransfer", () => {
  it("takes the largest srcset candidate from a Pinterest-style <img>", () => {
    const html = `<img src="https://i.pinimg.com/236x/ab/cd.jpg" srcset="https://i.pinimg.com/236x/ab/cd.jpg 1x, https://i.pinimg.com/474x/ab/cd.jpg 2x, https://i.pinimg.com/originals/ab/cd.jpg 4x" alt="x">`;
    expect(imageUrlFromTransfer(dt({ "text/html": html }))).toBe("https://i.pinimg.com/originals/ab/cd.jpg");
  });
  it("falls back to src and decodes entities", () => {
    expect(imageUrlFromTransfer(dt({ "text/html": `<img src="https://x.com/a.png?w=1&amp;h=2">` }))).toBe(
      "https://x.com/a.png?w=1&h=2",
    );
  });
  it("uses text/uri-list, skipping comments", () => {
    expect(imageUrlFromTransfer(dt({ "text/uri-list": "# comment\nhttps://cdn.site/p.webp" }))).toBe("https://cdn.site/p.webp");
  });
  it("accepts a plain image URL, ignores ordinary text and links", () => {
    expect(imageUrlFromTransfer(dt({ "text/plain": "https://a.b/c.jpeg" }))).toBe("https://a.b/c.jpeg");
    expect(imageUrlFromTransfer(dt({ "text/plain": "hello world" }))).toBeNull();
    expect(imageUrlFromTransfer(dt({ "text/plain": "https://pinterest.com/pin/123" }))).toBeNull();
    expect(imageUrlFromTransfer(dt({ "text/html": `<img src="data:image/png;base64,xx">` }))).toBeNull();
  });
});
