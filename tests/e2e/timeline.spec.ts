import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const timeline = (page: Page) => page.locator("[data-el-id]", { has: page.locator("[data-timeline-readout]") });
const readout = (page: Page) => page.locator("[data-timeline-readout]");
const clips = (page: Page) => page.locator("[data-clip]");
const notes = (page: Page) => page.locator("[data-note-id]");

async function addTimelineWithNotes(page: Page, texts: string[]) {
  await page.mouse.move(720, 260);
  await page.keyboard.press("m");
  await expect(timeline(page)).toHaveCount(1);
  const box = (await timeline(page).boundingBox())!;
  for (const [i, text] of texts.entries()) {
    await page.mouse.dblclick(box.x + 140 + i * 300, box.y + box.height + 150);
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
  }
  await page.keyboard.press("Meta+a");
  await timeline(page)
    .getByRole("button", { name: /Add selected/ })
    .click();
  await expect(clips(page)).toHaveCount(texts.length);
}

test("M adds a video timeline: story beats in seconds, no music controls", async ({ page }) => {
  await newProject(page, `E2E timeline ${Date.now()}`);
  await page.mouse.move(720, 400);
  await page.keyboard.press("m");
  await expect(readout(page)).toContainText("Runtime 1:00");
  await expect(timeline(page).locator("[data-section]")).toHaveCount(5);
  await expect(page.getByRole("textbox", { name: "BPM" })).toHaveCount(0);

  // Sections are editable in seconds: one more second of hook.
  await timeline(page).getByRole("button", { name: "Sections" }).click();
  await page.getByRole("button", { name: "Longer Hook" }).click();
  await expect(readout(page)).toContainText("Runtime 1:01");
  const field = page.getByRole("textbox", { name: "Seconds in Setup" });
  await field.fill("25");
  await field.press("Enter");
  await expect(readout(page)).toContainText("Runtime 1:11");
  await page.keyboard.press("Meta+z");
  await expect(readout(page)).toContainText("Runtime 1:01");
});

test("add selected cards as clips, drag snaps to half seconds, missing cards show", async ({ page }) => {
  await newProject(page, `E2E timeline clips ${Date.now()}`);
  await addTimelineWithNotes(page, ["Wide at dawn", "CU hands"]);
  await expect(clips(page).nth(0)).toHaveAttribute("aria-label", "Clip Wide at dawn");
  await expect(clips(page).nth(1)).toHaveAttribute("aria-label", "Clip CU hands");
  await expect(readout(page)).toContainText("Cut 0:04"); // 2 clips × 2 s

  // One undo removes both clips; redo brings them back.
  await page.keyboard.press("Meta+z");
  await expect(clips(page)).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+z");
  await expect(clips(page)).toHaveCount(2);

  // Drag the first clip ~1.2 s: it lands on 1 s (of 60 → left 1.667 %).
  const first = clips(page).nth(0);
  const lane = (await first.evaluate((el) => el.parentElement!.getBoundingClientRect().width)) as number;
  const px = (lane / 60) * 1.2;
  const b = (await first.boundingBox())!;
  const tlBefore = (await timeline(page).boundingBox())!;
  await page.mouse.move(b.x + 6, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 6 + px, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  expect(parseFloat(await first.evaluate((el) => el.style.left))).toBeCloseTo(100 / 60, 2);
  // The card itself did not move.
  expect((await timeline(page).boundingBox())!.x).toBeCloseTo(tlBefore.x, 0);
  await expect(clips(page).nth(0)).toHaveClass(/ring-danger/); // now overlaps clip 2
  await page.keyboard.press("Meta+z");
  await expect.poll(() => first.evaluate((el) => el.style.left)).toBe("0%");

  // Delete the second note card: its clip stays, marked missing.
  const note = page.locator("[data-el-id]", { hasText: "CU hands", hasNot: page.locator("[data-timeline-readout]") });
  await page.keyboard.press("Escape"); // clear the select-all, or the click keeps the group
  await note.click({ position: { x: 20, y: 60 } });
  await page.keyboard.press("Backspace");
  await expect(page.locator("[data-clip='missing']")).toHaveCount(1);
  await expect(page.locator("[data-clip='missing']")).toHaveAttribute("aria-label", "Clip Missing card");

  // Removing a clip with × is one undo step.
  await clips(page).nth(0).hover();
  await page.getByRole("button", { name: "Remove clip Wide at dawn" }).click();
  await expect(clips(page)).toHaveCount(1);
  await page.keyboard.press("Meta+z");
  await expect(clips(page)).toHaveCount(2);
});

test("idea track: double-click adds a text note at that time, edit and remove it", async ({ page }) => {
  await newProject(page, `E2E timeline notes ${Date.now()}`);
  await page.mouse.move(720, 300);
  await page.keyboard.press("m");
  const lane = timeline(page).locator("[data-note-lane]");
  await expect(lane).toContainText("Idea track");
  const box = (await lane.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.type("Lo-fi beat drops here");
  await page.keyboard.press("Enter");
  await expect(notes(page)).toHaveCount(1);
  await expect(notes(page)).toHaveAttribute("aria-label", "Note Lo-fi beat drops here");
  // Centred on the click: 30 s − 2 s = 28 s of 60.
  expect(parseFloat(await notes(page).evaluate((el) => el.style.left))).toBeCloseTo((28 / 60) * 100, 0);
  // No note card was created on the canvas by the double-click.
  await expect(page.locator("[data-el-id]")).toHaveCount(1);

  // Double-click the note to edit; emptying it removes it.
  await notes(page).dblclick();
  await page.getByRole("textbox", { name: "Note text" }).fill("");
  await page.keyboard.press("Enter");
  await expect(notes(page)).toHaveCount(0);

  // + Note adds one too, and × removes it.
  await timeline(page).getByRole("button", { name: "+ Note" }).click();
  await page.keyboard.type("Whoosh SFX");
  await page.keyboard.press("Enter");
  await expect(notes(page)).toHaveAttribute("aria-label", "Note Whoosh SFX");
  await notes(page).hover();
  await page.getByRole("button", { name: "Remove note Whoosh SFX" }).click();
  await expect(notes(page)).toHaveCount(0);
});

test("dropping an image on the timeline makes an image card and a clip at the drop time", async ({ page }) => {
  await newProject(page, `E2E timeline drop ${Date.now()}`);
  await page.mouse.move(720, 300);
  await page.keyboard.press("m");
  const lane = timeline(page).locator("[data-clip-lane]");
  const box = (await lane.boundingBox())!;
  // 1×1 red PNG.
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const dt = await page.evaluateHandle((b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const d = new DataTransfer();
    d.items.add(new File([bytes], "frame.png", { type: "image/png" }));
    return d;
  }, png);
  const at = { clientX: box.x + box.width / 4, clientY: box.y + box.height / 2 };
  await lane.dispatchEvent("dragover", { dataTransfer: dt, ...at });
  await lane.dispatchEvent("drop", { dataTransfer: dt, ...at });
  await expect(clips(page)).toHaveCount(1);
  await expect(clips(page)).toHaveAttribute("aria-label", "Clip frame");
  expect(parseFloat(await clips(page).evaluate((el) => el.style.left))).toBeCloseTo(25, 0); // 15 s of 60
  await expect(page.locator("[data-el-id]")).toHaveCount(2); // the timeline + the new image card
});

const T = "2026-01-01T00:00:00.000Z";
const TOKEN = "TimelineShareToken012345";
const base = {
  projectId: "prj_1",
  boardId: "brd_1",
  z: 2,
  rotation: 0,
  parentId: null,
  color: "none",
  locked: false,
  createdBy: "user",
  createdAt: T,
  updatedAt: T,
};
const SNAPSHOT = {
  projects: {
    prj_1: {
      id: "prj_1",
      title: "Brand film",
      client: "",
      type: "brand-film",
      status: "pitching",
      deadline: null,
      coverElementId: null,
      rootBoardId: "brd_1",
      activeGearProfileId: null,
      createdAt: T,
      updatedAt: T,
      share: { token: TOKEN, createdAt: T },
    },
  },
  boards: { brd_1: { id: "brd_1", projectId: "prj_1", parentBoardId: null, title: "Brand film", createdAt: T, updatedAt: T } },
  elements: {
    n1: { ...base, id: "n1", type: "note", x: 0, y: 360, w: 240, h: 140, content: { text: "Opening wide" } },
    t1: {
      ...base,
      id: "t1",
      type: "timeline",
      x: 0,
      y: 0,
      w: 960,
      h: 300,
      content: {
        clips: [{ id: "c1", elementId: "n1", start: 0, len: 4 }],
        notes: [{ id: "m1", text: "Piano swell", start: 0, len: 6 }],
      },
    },
  },
  connectors: {},
  comments: {},
  scenes: {},
  shots: {},
  scriptVersions: {},
  shootDays: {},
  gearProfiles: {},
};

test("on a share link the timeline plays but cannot be edited", async ({ page }) => {
  await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ json: SNAPSHOT }));
  await page.goto(`/s/${TOKEN}`);
  await expect(readout(page)).toContainText("Runtime 1:00");
  await expect(timeline(page).getByRole("button", { name: /Add selected/ })).toHaveCount(0);
  await expect(timeline(page).getByRole("button", { name: "Sections" })).toHaveCount(0);
  await expect(timeline(page).getByRole("button", { name: "+ Note" })).toHaveCount(0);
  await expect(clips(page)).toHaveAttribute("aria-label", "Clip Opening wide");
  await expect(notes(page)).toHaveAttribute("aria-label", "Note Piano swell");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(readout(page)).toContainText("Now Opening wide");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
});
