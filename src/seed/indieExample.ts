"use client";

import { lookup } from "@/canvas/actions";
import { planChanges, relayoutStacks } from "@/canvas/operations";
import { newProjectRecords } from "@/core/board/factory";
import type { ColorTag, ConnectorRecord, ElementRecord } from "@/core/board/records";
import { createProject } from "@/core/commands";
import { newId, systemClock } from "@/core/ids";
import { emptyDocState } from "@/core/state";
import { importImageFile, type ImportedImage } from "@/data/assets";
import { elementRegistry } from "@/elements/registry";
import { fetchRemoteImage } from "@/integrations/remote-image/fetch";
import { getWorkspace } from "@/state/workspace";

/**
 * Reference images from the owner's Pinterest board "LOOKBOOK_6 - Indie" (pinterest.com/fpetio2001/lookbook_6-indie).
 * Only the URLs live in the repo; the images are fetched through /api/image-proxy when the example is created.
 */
const PIN = (path: string) => `https://i.pinimg.com/564x/${path}.jpg`;
const REFS = {
  whitePanel: PIN("5e/53/b0/5e53b02056408de72be4c900121f041d"),
  backdropBW: PIN("9b/d4/74/9bd474b5268496b364508b65765fc6e1"),
  frameInForest: PIN("af/7e/27/af7e27382ba1b2947df6785992d18d4a"),
  bandBlueSky: PIN("08/a5/9d/08a59dc315fd6577c9651d3ab91b44cb"),
  bandInGrass: PIN("5b/ef/77/5bef77a4744c0e98d5a95b6b728f9fef"),
  goldenRun: PIN("c8/92/ee/c892ee0d77bc30afd098b43f4489e845"),
  sofaRentFree: PIN("43/bb/83/43bb83641ef91cb52ed7d343ccc2b8ab"),
  blueHour: PIN("26/f1/e0/26f1e0e368b122433a7c49eb31c09ce6"),
  drumsInField: PIN("c7/03/c5/c703c57b4afe158a3884b404ababa137"),
  topDownGuitar: PIN("98/f2/29/98f229c140d088affc0ccc3ddebd640e"),
  mirrorInGrass: PIN("5e/5d/0b/5e5d0b9b121eb5a35884206d0214eac2"),
  guitarInField: PIN("ab/7c/a5/ab7ca59bf9b6e6b1450c5e135ae161ea"),
} as const;
type Ref = keyof typeof REFS;

/**
 * Creates "Field Day", a complete indie music-video pre-production board that uses every element type:
 * headings (H1/H2, one locked), sections, columns, notes with colour tags, checklists, images and connectors.
 * Returns the new project id.
 */
export async function createIndieExample(onProgress?: (msg: string) => void): Promise<string> {
  const { bus, autosaver, assets } = getWorkspace();
  const now = systemClock();
  const { project, rootBoard } = newProjectRecords({
    title: "Field Day — indie music video",
    client: "Example board",
    type: "music-video",
    now,
  });
  bus.replaceState(emptyDocState());
  bus.dispatch(createProject({ project, rootBoard }), { history: false });

  // Images first: if a download fails, that card is skipped and the rest of the board still gets built.
  const names = Object.keys(REFS) as Ref[];
  let done = 0;
  const imgs = new Map<Ref, ImportedImage>();
  await Promise.all(
    names.map(async (name) => {
      try {
        imgs.set(name, await importImageFile(assets, await fetchRemoteImage(REFS[name]), name));
      } catch (err) {
        console.warn(`Example board: could not load ${name}`, err);
      }
      onProgress?.(`Loading references ${++done}/${names.length}…`);
    }),
  );

  const base = { projectId: project.id, boardId: rootBoard.id, now };
  const h = (t: string) => elementRegistry.get(t).handler;
  const els: ElementRecord[] = [];
  const conns: ConnectorRecord[] = [];
  const add = (e: ElementRecord) => (els.push(e), e);
  const note = (
    x: number,
    y: number,
    w: number,
    hh: number,
    text: string,
    parentId: string | null = null,
    color: ColorTag = "none",
  ) => add(h("note").create({ ...base, x, y, w, h: hh, z: 2, parentId, color, content: { text } }));
  const check = (
    x: number,
    y: number,
    w: number,
    hh: number,
    items: string[],
    doneCount: number,
    parentId: string | null = null,
  ) =>
    add(
      h("checklist").create({
        ...base,
        x,
        y,
        w,
        h: hh,
        z: 2,
        parentId,
        content: { text: items.join("\n"), done: items.map((_, i) => i < doneCount) },
      }),
    );
  const image = (ref: Ref, x: number, y: number, w: number, parentId: string | null = null) => {
    const img = imgs.get(ref);
    if (!img) return null;
    return add(
      h("image").create({
        ...base,
        x,
        y,
        w,
        h: Math.round((w * img.naturalH) / img.naturalW),
        z: 2,
        parentId,
        content: { ...img, caption: null, captionOf: null },
      }),
    );
  };
  const link = (a: ElementRecord | null, b: ElementRecord | null, style: "solid" | "dashed" = "solid", label = "") => {
    if (a && b)
      conns.push({
        id: newId("connector"),
        projectId: project.id,
        boardId: rootBoard.id,
        fromId: a.id,
        toId: b.id,
        style,
        curved: true,
        label,
        createdBy: "user",
        createdAt: now,
        updatedAt: now,
      });
  };

  // ── Title ─────────────────────────────────────────────
  const title = add(
    h("heading").create({
      ...base,
      x: 0,
      y: 0,
      w: 1400,
      h: 64,
      z: 3,
      content: { text: "FIELD DAY — indie music video", level: 1 },
    }),
  );
  title.locked = true;
  add(
    h("heading").create({
      ...base,
      x: 0,
      y: 70,
      w: 1400,
      h: 44,
      z: 3,
      content: { text: "Spec treatment · one field, one afternoon · 3:24", level: 2 },
    }),
  );

  // ── 01 Story & look ───────────────────────────────────
  const story = add(
    h("section").create({
      ...base,
      x: 0,
      y: 160,
      w: 1000,
      h: 690,
      z: 0,
      color: "yellow",
      content: { title: "01 · Story & look" },
    }),
  );
  note(
    40,
    230,
    440,
    200,
    'LOGLINE\nA band spends one endless summer afternoon in a field: white backdrops in the grass, a sofa under the sky, a mirror on the ground. The song plays like a memory we\'re already nostalgic for.\n\nTrack: "Rent Free" · 3:24 · 112 BPM',
    story.id,
  );
  const look = note(
    40,
    450,
    440,
    170,
    "LOOK & GRADE\nGolden-hour warmth, soft halation, lifted blacks, 16mm grain.\nMotion blur as emotion: 6–12° shutter on the run.\nBridge goes cold: blue-hour silhouettes, one practical rim light.",
    story.id,
    "yellow",
  );
  note(
    40,
    640,
    440,
    130,
    "EDIT RHYTHM\nCut on the snare, hold the wides. Speed-ramp into the chorus run (shot 04). Title card burned in on the outro.",
    story.id,
  );
  const golden = image("goldenRun", 520, 230, 220, story.id);
  image("sofaRentFree", 520, 470, 220, story.id);
  const blue = image("blueHour", 770, 230, 190, story.id);
  link(look, golden, "solid", "chorus");
  link(look, blue, "dashed", "bridge");

  // ── 02 Set pieces ─────────────────────────────────────
  const sets = add(
    h("section").create({
      ...base,
      x: 1060,
      y: 160,
      w: 1000,
      h: 800,
      z: 0,
      color: "green",
      content: { title: "02 · Set pieces" },
    }),
  );
  const panel = image("whitePanel", 1100, 230, 200, sets.id);
  image("backdropBW", 1320, 230, 200, sets.id);
  image("frameInForest", 1540, 230, 200, sets.id);
  const mirror = image("mirrorInGrass", 1780, 230, 240, sets.id);
  const backdrop = note(
    1100,
    560,
    640,
    130,
    "WHITE BACKDROP IN THE FIELD\n3×2 m muslin on two C-stands, sandbagged. Shoot it from both sides at golden hour: front for portraits, behind for the glowing silhouette.",
    sets.id,
    "green",
  );
  const mirrorNote = note(
    1780,
    495,
    240,
    195,
    "MIRROR ON THE GROUND\n120 cm oval mirror. Top-down from a 3 m ladder: sky and face in the glass, feet at frame bottom.",
    sets.id,
  );
  check(
    1100,
    715,
    420,
    205,
    [
      "White muslin 3×2 m + 2 C-stands",
      "Sandbags ×4",
      "Oval mirror 120 cm",
      "Plaid sofa (vintage)",
      "Practical amp + two guitars",
      "Picnic blanket",
      "Handheld smoke",
    ],
    2,
    sets.id,
  );
  link(backdrop, panel);
  link(mirrorNote, mirror);

  // ── Shot list (column) ────────────────────────────────
  const shots = add(h("column").create({ ...base, x: 2120, y: 160, z: 1, content: { title: "Shot list" } }));
  const shot = (text: string, color: ColorTag) => note(shots.x, shots.y, 280, 120, text, shots.id, color);
  const s1 = shot("01 · WS\nBand in the long grass, locked off. Hold 6 s.", "red");
  shot("02 · MS\nSinger in front of the white backdrop, wind in the cloth. 50mm.", "red");
  shot("03 · TOP-DOWN\nSinger lying next to the guitar; drone rises slowly.", "orange");
  shot("04 · RUN\nGolden-hour run, 6° shutter, handheld. Speed-ramp into chorus.", "red");
  const s5 = shot("05 · INSERT\nMirror on the ground: sky + face, feet at frame bottom.", "orange");
  shot("06 · BRIDGE\nBlue-hour silhouettes, slow push-in, practical rim.", "none");
  shot('07 · OUTRO\nSofa wide, "rent free" title card burned in.', "none");
  shots.content = h("column").withChildOrder(
    shots,
    els.filter((e) => e.parentId === shots.id).map((e) => e.id),
  );

  // ── Band & wardrobe (column) ──────────────────────────
  const band = add(h("column").create({ ...base, x: 2470, y: 160, z: 1, content: { title: "Band & wardrobe" } }));
  const bandRefs = [image("bandInGrass", band.x, band.y, 280, band.id), image("bandBlueSky", band.x, band.y, 280, band.id)];
  note(
    band.x,
    band.y,
    280,
    150,
    "WARDROBE\nEarth tones, washed denim, white tees. One red accent: the guitar strap. No logos.",
    band.id,
    "red",
  );
  band.content = h("column").withChildOrder(
    band,
    els.filter((e) => e.parentId === band.id).map((e) => e.id),
  );

  // ── 03 Shoot day ──────────────────────────────────────
  const day = add(
    h("section").create({ ...base, x: 2840, y: 160, w: 760, h: 470, z: 0, color: "blue", content: { title: "03 · Shoot day" } }),
  );
  check(
    2880,
    230,
    330,
    185,
    [
      "15:00 Call, unload, backdrop up",
      "16:00 Band wide + backdrop (01–02)",
      "17:30 Top-down + mirror (03, 05)",
      "19:20 Golden-hour run (04) · sunset 20:41",
      "20:45 Blue-hour bridge (06)",
      "21:30 Wrap",
    ],
    0,
    day.id,
  );
  check(
    3240,
    230,
    320,
    205,
    [
      "FX3 + 24–70 / 50mm",
      "Vari-ND 0.6–1.8",
      "Drone (top-down)",
      "Ladder 3 m",
      "V-mounts ×6",
      "Wireless monitor",
      "Playback speaker",
    ],
    3,
    day.id,
  );
  note(
    2880,
    460,
    680,
    120,
    "WEATHER BACKUP\nRain: same set-ups in the barn, backdrop indoors, swap the run for slow-mo hair flips. Wind over 30 km/h: drop the backdrop, keep the mirror.",
    day.id,
    "blue",
  );

  // ── Performance refs ──────────────────────────────────
  // Under the story section; connectors stay short (neighbours only) so the board reads cleanly.
  add(h("heading").create({ ...base, x: 0, y: 900, w: 900, h: 44, z: 3, content: { text: "Performance refs", level: 2 } }));
  image("drumsInField", 0, 960, 420);
  image("topDownGuitar", 440, 960, 284);
  image("guitarInField", 744, 960, 160);
  link(s1, bandRefs[0]);
  link(s5, mirror, "dashed");

  bus.dispatch(
    planChanges(bus.state, (d) => {
      for (const e of els) d.elements[e.id] = e;
      for (const c of conns) d.connectors[c.id] = c;
      relayoutStacks(d, lookup, [shots.id, band.id]);
    }),
    { label: "Create example board", history: false },
  );
  autosaver.markAllDirty();
  onProgress?.("Saving…");
  await autosaver.flush();
  return project.id;
}
