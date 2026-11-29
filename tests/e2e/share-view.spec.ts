import { expect, test } from "@playwright/test";

const T = "2026-01-01T00:00:00.000Z";
const TOKEN = "TestShareToken0123456789";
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
      title: "Client preview",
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
  boards: {
    brd_1: { id: "brd_1", projectId: "prj_1", parentBoardId: null, title: "Client preview", createdAt: T, updatedAt: T },
  },
  elements: {
    n1: { ...base, id: "n1", type: "note", x: 0, y: 0, w: 240, h: 140, content: { text: "Golden hour run" } },
    c1: {
      ...base,
      id: "c1",
      type: "checklist",
      x: 300,
      y: 0,
      w: 260,
      h: 150,
      content: { text: "Batteries\nND filters", done: [true, false] },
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

test("a shared link is view-only: same board, pan and zoom, no edits", async ({ page }) => {
  await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ json: SNAPSHOT }));
  await page.goto(`/s/${TOKEN}`);
  const note = page.locator("[data-el-id='n1']");
  await expect(note).toContainText("Golden hour run");
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Add elements" })).toHaveCount(0);
  await expect(page.getByLabel("Undo")).toHaveCount(0);

  // Dragging a card pans the view: the card moves on screen, its board position does not.
  await page.waitForTimeout(700); // let the initial zoom-to-fit flight settle
  const before = (await note.boundingBox())!;
  await page.mouse.move(before.x + 60, before.y + 60);
  await page.mouse.down();
  await page.mouse.move(before.x + 260, before.y + 160, { steps: 8 });
  await page.mouse.up();
  const after = (await note.boundingBox())!;
  expect(Math.abs(after.x - before.x - 200)).toBeLessThan(3);
  await expect(page.getByRole("toolbar", { name: "Selection" })).toHaveCount(0);

  // No creating, editing or ticking.
  await page.mouse.dblclick(after.x + 600, after.y + 400);
  await page.keyboard.press("n");
  await note.dblclick();
  await page.keyboard.type("x");
  await expect(page.locator("[data-el-id]")).toHaveCount(2);
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "ND filters" })).toBeDisabled();

  // Zoom still works.
  await page.getByLabel("Zoom in").click();
  await expect(page.getByText("125%")).toBeVisible();
});

test("an unknown or revoked link shows a friendly message", async ({ page }) => {
  await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ status: 404, body: "not found" }));
  await page.goto(`/s/${TOKEN}`);
  await expect(page.getByText("This board is no longer shared.")).toBeVisible();
});
