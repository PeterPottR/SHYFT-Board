import { describe, expect, it } from "vitest";
import { parseHtmlMeta, parseVideoUrl } from "./parse";

describe("parseVideoUrl", () => {
  it("recognises YouTube links", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      " https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ ",
    ])
      expect(parseVideoUrl(url), url).toEqual({ kind: "youtube", embedId: "dQw4w9WgXcQ" });
  });

  it("recognises Vimeo links", () => {
    for (const url of [
      "https://vimeo.com/76979871",
      "https://vimeo.com/channels/staffpicks/76979871",
      "https://player.vimeo.com/video/76979871?h=abc",
    ])
      expect(parseVideoUrl(url), url).toEqual({ kind: "vimeo", embedId: "76979871" });
  });

  it("falls back to web", () => {
    for (const url of [
      "https://example.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/@channel",
      "https://www.youtube.com/watch?v=short",
      "https://vimeo.com/about",
      "javascript:alert(1)",
      "not a url",
    ])
      expect(parseVideoUrl(url), url).toEqual({ kind: "web", embedId: null });
  });
});

describe("parseHtmlMeta", () => {
  it("prefers og tags and makes relative images absolute", () => {
    const html = `<html><head><title>Fallback</title>
      <meta property="og:title" content="Big &amp; Bold">
      <meta content='Desc here' name='description'>
      <meta property="og:site_name" content="Studio">
      <meta property="og:image" content="/img/cover.jpg"></head></html>`;
    expect(parseHtmlMeta(html, "https://studio.example/work/1")).toEqual({
      title: "Big & Bold",
      description: "Desc here",
      siteName: "Studio",
      thumbUrl: "https://studio.example/img/cover.jpg",
    });
  });

  it("falls back to <title>, twitter tags and the host; drops non-https images", () => {
    const html = `<title> Plain  page </title><meta name="twitter:image" content="http://insecure.example/a.png">`;
    expect(parseHtmlMeta(html, "https://www.example.com/")).toEqual({
      title: "Plain page",
      description: "",
      siteName: "example.com",
      thumbUrl: null,
    });
  });
});
