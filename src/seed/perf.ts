"use client";

import type { ConnectorRecord, ElementRecord } from "@/core/board/records";
import { newId, systemClock } from "@/core/ids";
import { importImageFile } from "@/data/assets";
import { elementRegistry } from "@/elements/registry";
import { lookup } from "@/canvas/actions";
import { planChanges, relayoutStacks } from "@/canvas/operations";
import { getWorkspace } from "@/state/workspace";

const WORDS =
  "golden hour rim light handheld follow low angle tracking shot macro detail product hero reveal slow push in crowd energy night city neon reflections drone orbit wide establishing intimate close up texture steam engine sound".split(
    " ",
  );
const sentence = (i: number, n: number) => Array.from({ length: n }, (_, k) => WORDS[(i * 7 + k * 3) % WORDS.length]).join(" ");

/** Gradient placeholder image (generated, no third-party assets). */
async function gradientBlob(i: number): Promise<Blob> {
  const c = new OffscreenCanvas(960, 540);
  const ctx = c.getContext("2d")!;
  const h1 = (i * 47) % 360;
  const h2 = (h1 + 60 + (i % 5) * 20) % 360;
  const g = ctx.createLinearGradient(0, 0, 960, 540);
  g.addColorStop(0, `hsl(${h1} 55% 35%)`);
  g.addColorStop(1, `hsl(${h2} 60% 12%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 960, 540);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.arc(200 + ((i * 97) % 560), 270, 120 + (i % 4) * 30, 0, Math.PI * 2);
  ctx.fill();
  return c.convertToBlob({ type: "image/jpeg", quality: 0.82 });
}

/** Fills a board with ~350 elements (sections, columns, notes, images, connectors) to profile pan/zoom. */
export async function seedPerfBoard(projectId: string, boardId: string, onProgress?: (msg: string) => void): Promise<void> {
  const { bus, assets } = getWorkspace();
  const now = systemClock();
  const h = (t: string) => elementRegistry.get(t).handler;
  const base = { projectId, boardId, now };
  const els: ElementRecord[] = [];
  const connectors: ConnectorRecord[] = [];

  for (let s = 0; s < 6; s++) {
    const sx = (s % 3) * 1400;
    const sy = Math.floor(s / 3) * 1300;
    const section = h("section").create({
      ...base,
      x: sx,
      y: sy,
      w: 1300,
      h: 1200,
      color: (["blue", "green", "purple", "orange", "teal", "pink"] as const)[s],
      content: { title: `Scene block ${s + 1}` },
    });
    els.push(section);
    for (let c = 0; c < 2; c++) {
      const col = h("column").create({
        ...base,
        x: sx + 40 + c * 330,
        y: sy + 70,
        parentId: section.id,
        z: 1,
        content: { title: `Shots ${s + 1}.${c + 1}` },
      });
      const kids = Array.from({ length: 6 }, (_, k) =>
        h("note").create({
          ...base,
          x: col.x,
          y: col.y,
          parentId: col.id,
          z: 2,
          content: { text: sentence(s * 20 + c * 6 + k, 8 + (k % 4) * 3) },
        }),
      );
      col.content = h("column").withChildOrder(
        col,
        kids.map((k) => k.id),
      );
      els.push(col, ...kids);
    }
    for (let n = 0; n < 12; n++) {
      els.push(
        h("note").create({
          ...base,
          x: sx + 720 + (n % 2) * 270,
          y: sy + 70 + Math.floor(n / 2) * 180,
          parentId: section.id,
          z: 2,
          content: { text: sentence(s * 31 + n, 6 + (n % 5) * 4) },
        }),
      );
    }
  }
  for (let n = 0; n < 120; n++) {
    els.push(
      h("note").create({
        ...base,
        x: -1800 + (n % 6) * 270,
        y: Math.floor(n / 6) * 180,
        z: 2,
        content: { text: sentence(n, 5 + (n % 6) * 3) },
      }),
    );
  }
  els.push(
    h("heading").create({ ...base, x: 0, y: -200, z: 3, content: { text: "Performance board · 350 elements", level: 1 } }),
  );

  for (let batch = 0; batch < 60; batch += 12) {
    onProgress?.(`Generating images ${batch}/60…`);
    const imgs = await Promise.all(
      Array.from({ length: 12 }, async (_, k) =>
        importImageFile(assets, await gradientBlob(batch + k), `Reference ${batch + k + 1}`),
      ),
    );
    imgs.forEach((img, k) => {
      const i = batch + k;
      els.push(
        h("image").create({
          ...base,
          x: 4300 + (i % 6) * 340,
          y: Math.floor(i / 6) * 230,
          w: 320,
          h: 180,
          z: 2,
          content: { ...img, caption: null, captionOf: null },
        }),
      );
    });
  }
  const notes = els.filter((e) => e.type === "note" && !e.parentId);
  for (let i = 0; i < 24; i++) {
    const a = notes[i * 3];
    const b = notes[i * 3 + 7];
    if (!a || !b) continue;
    connectors.push({
      id: newId("connector"),
      projectId,
      boardId,
      fromId: a.id,
      toId: b.id,
      style: i % 3 ? "solid" : "dashed",
      curved: true,
      label: "",
      createdBy: "user",
      createdAt: now,
      updatedAt: now,
    });
  }

  const cmds = planChanges(bus.state, (d) => {
    for (const e of els) d.elements[e.id] = e;
    for (const c of connectors) d.connectors[c.id] = c;
    relayoutStacks(
      d,
      lookup,
      els.filter((e) => e.type === "column").map((e) => e.id),
    );
  });
  bus.dispatch(cmds, { label: "Load performance board" });
  onProgress?.(`Added ${els.length} elements`);
}
