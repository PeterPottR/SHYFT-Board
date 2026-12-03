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

async function addTimelineWithNotes(page: Page, notes: string[]) {
  await page.mouse.move(720, 260);
  await page.keyboard.press("m");
  await expect(timeline(page)).toHaveCount(1);
  const box = (await timeline(page).boundingBox())!;
  for (const [i, text] of notes.entries()) {
    await page.mouse.dblclick(box.x + 140 + i * 300, box.y + box.height + 150);
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
  }
  await page.keyboard.press("Meta+a");
  await timeline(page)
    .getByRole("button", { name: /Add selected/ })
    .click();
  await expect(clips(page)).toHaveCount(notes.length);
}

test("M adds a timeline: runtime follows the tempo", async ({ page }) => {
  await newProject(page, `E2E timeline ${Date.now()}`);
  await page.mouse.move(720, 400);
  await page.keyboard.press("m");
  await expect(readout(page)).toContainText("Runtime 1:20");
  await expect(timeline(page).locator("[data-section]")).toHaveCount(6);

  const bpm = page.getByRole("textbox", { name: "BPM" });
  await bpm.fill("60");
  await bpm.press("Enter");
  await expect(readout(page)).toContainText("Runtime 2:40");
  await page.keyboard.press("Meta+z");
  await expect(readout(page)).toContainText("Runtime 1:20");

  // Sections are editable: one more bar in the intro adds 2 s at 120 BPM.
  await timeline(page).getByRole("button", { name: "Sections" }).click();
  await page.getByRole("button", { name: "More bars in Intro" }).click();
  await expect(readout(page)).toContainText("Runtime 1:22");
});

test("add selected cards as clips, drag snaps to the beat, missing cards show", async ({ page }) => {
  await newProject(page, `E2E timeline clips ${Date.now()}`);
  await addTimelineWithNotes(page, ["Wide at dawn", "CU hands"]);
  await expect(clips(page).nth(0)).toHaveAttribute("aria-label", "Clip Wide at dawn");
  await expect(clips(page).nth(1)).toHaveAttribute("aria-label", "Clip CU hands");
  await expect(readout(page)).toContainText("Cut 0:04"); // 2 clips × 1 bar × 2 s

  // One undo removes both clips; redo brings them back.
  await page.keyboard.press("Meta+z");
  await expect(clips(page)).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+z");
  await expect(clips(page)).toHaveCount(2);

  // Drag the first clip ~2.4 beats: it lands on beat 2 (of 160 → left 1.25 %).
  const first = clips(page).nth(0);
  const lane = (await first.evaluate((el) => el.parentElement!.getBoundingClientRect().width)) as number;
  const px = (lane / 160) * 2.4;
  const b = (await first.boundingBox())!;
  const tlBefore = (await timeline(page).boundingBox())!;
  await page.mouse.move(b.x + 6, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 6 + px, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(first).toHaveCSS("left", /.+/);
  expect(await first.evaluate((el) => el.style.left)).toBe("1.25%");
  // The card itself did not move.
  expect((await timeline(page).boundingBox())!.x).toBeCloseTo(tlBefore.x, 0);
  await expect(clips(page).nth(0)).toHaveClass(/ring-danger/); // now overlaps clip 2
  await page.keyboard.press("Meta+z");
  await expect.poll(() => first.evaluate((el) => el.style.left)).toBe("0%");

  // Delete the second note: its clip stays, marked missing.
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
      title: "Music video",
      client: "",
      type: "music-video",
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
  boards: { brd_1: { id: "brd_1", projectId: "prj_1", parentBoardId: null, title: "Music video", createdAt: T, updatedAt: T } },
  elements: {
    n1: { ...base, id: "n1", type: "note", x: 0, y: 300, w: 240, h: 140, content: { text: "Opening wide" } },
    t1: {
      ...base,
      id: "t1",
      type: "timeline",
      x: 0,
      y: 0,
      w: 960,
      h: 220,
      content: { clips: [{ id: "c1", elementId: "n1", startBeat: 0, lenBeats: 8 }] },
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
  await expect(readout(page)).toContainText("Runtime 1:20");
  await expect(timeline(page).getByRole("button", { name: /Add selected/ })).toHaveCount(0);
  await expect(timeline(page).getByRole("button", { name: "Sections" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "BPM" })).toBeDisabled();
  await expect(clips(page)).toHaveAttribute("aria-label", "Clip Opening wide");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(readout(page)).toContainText("Now Opening wide");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
});
