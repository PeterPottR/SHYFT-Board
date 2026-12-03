"use client";

import { elementCommands } from "@/core/commands";
import { systemClock } from "@/core/ids";
import { getWorkspace } from "@/state/workspace";
import type { ImageContent } from "../image/model";
import { elementRegistry } from "../registry";
import { extractPalette } from "./palette";

const cmd = elementCommands(() => undefined);
const GAP = 12;

/** The 5-colour palette of an image card's thumbnail (empty when it is not an image or has no pixels). */
export async function readImagePalette(imageId: string): Promise<string[]> {
  const { bus, assets } = getWorkspace();
  const img = bus.state.elements[imageId];
  if (img?.type !== "image") return [];
  const c = img.content as ImageContent;
  const blob = await assets.get(c.thumbId ?? c.assetId);
  if (!blob) return [];
  const bitmap = await createImageBitmap(blob);
  let colors: string[];
  try {
    const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = new OffscreenCanvas(w, h).getContext("2d");
    if (!ctx) return [];
    ctx.drawImage(bitmap, 0, 0, w, h);
    colors = extractPalette(ctx.getImageData(0, 0, w, h).data, 5);
  } finally {
    bitmap.close();
  }
  return colors;
}

/** Reads an image card's thumbnail and adds its 5-colour palette as swatch cards in a row under it (one undo step). */
export async function paletteFromImage(imageId: string): Promise<string[]> {
  const { bus } = getWorkspace();
  const img = bus.state.elements[imageId];
  if (img?.type !== "image") return [];
  const colors = await readImagePalette(imageId);
  if (!colors.length) return [];

  const handler = elementRegistry.get("swatch").handler;
  // Fit the row to the image width, but never so small that the hex label stops fitting.
  const w = Math.max(88, Math.min(handler.defaultSize.w, Math.floor((img.w - GAP * (colors.length - 1)) / colors.length)));
  const h = Math.round((w * handler.defaultSize.h) / handler.defaultSize.w);
  const z = Object.values(bus.state.elements).reduce((m, e) => (e.boardId === img.boardId ? Math.max(m, e.z) : m), 0);
  const now = systemClock();
  const elements = colors.map((hex, i) =>
    handler.create({
      projectId: img.projectId,
      boardId: img.boardId,
      x: img.x + i * (w + GAP),
      y: img.y + img.h + GAP,
      w,
      h,
      z: z + 1 + i,
      content: { hex, name: "" },
      now,
    }),
  );
  bus.dispatch(cmd.createElements({ elements }), { label: "Extract palette" });
  return elements.map((e) => e.id);
}
