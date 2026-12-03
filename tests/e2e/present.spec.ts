import { expect, test } from "@playwright/test";
import { openFieldDay } from "./fieldDay";

const counter = (page: import("@playwright/test").Page) => page.getByTestId("slide-counter");
const worldTransform = (page: import("@playwright/test").Page) =>
  page.locator("[data-canvas-viewport] > div").first().evaluate((el) => (el as HTMLElement).style.transform);

test("presenting Field Day: slides in reading order, no edits, Esc restores the camera", async ({ page }) => {
  await openFieldDay(page);
  const before = await worldTransform(page);
  await page.getByRole("button", { name: "Present" }).click();
  await expect(counter(page)).toHaveText(/^1 \/ \d+$/);
  await expect(page.getByRole("toolbar", { name: "Presenter" })).toContainText("01 · Story & look");
  await expect(page.getByRole("toolbar", { name: "Add elements" })).toBeHidden();
  await expect(page.locator("header:visible")).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(/^3 \/ \d+$/);
  await page.waitForTimeout(1100);

  const cards = await page.locator("[data-el-id]").count();
  await page.keyboard.press("n");
  await page.keyboard.press("t");
  await page.waitForTimeout(200);
  await expect(page.locator("[data-el-id]")).toHaveCount(cards);
  await expect(counter(page)).toHaveText(/^3 \//);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("toolbar", { name: "Presenter" })).toHaveCount(0);
  await expect(page.locator("header:visible")).toHaveCount(1);
  await page.waitForTimeout(1000);
  expect(await worldTransform(page)).toBe(before);
});

const T = "2026-01-01T00:00:00.000Z";
const TOKEN = "TestShareToken0123456789";
const base = {
  projectId: "prj_1",
  boardId: "brd_1",
  z: 0,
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
      title: "Client deck",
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
    brd_1: { id: "brd_1", projectId: "prj_1", parentBoardId: null, title: "Client deck", createdAt: T, updatedAt: T },
  },
  elements: {
    s2: { ...base, id: "s2", type: "section", x: 1000, y: 10, w: 800, h: 500, content: { title: "Locations" } },
    s1: { ...base, id: "s1", type: "section", x: 0, y: 0, w: 800, h: 500, content: { title: "Story" } },
    n1: { ...base, id: "n1", z: 2, parentId: "s1", type: "note", x: 40, y: 80, w: 240, h: 140, content: { text: "Golden hour" } },
  },
  connectors: {},
  comments: {},
  scenes: {},
  shots: {},
  scriptVersions: {},
  shootDays: {},
  gearProfiles: {},
};

test.describe("share link in presenter mode", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("?present=1 opens the presenter and a swipe advances it", async ({ page }) => {
    await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ json: SNAPSHOT }));
    await page.goto(`/s/${TOKEN}?present=1`);
    await expect(counter(page)).toHaveText("1 / 2");
    await expect(page.getByRole("toolbar", { name: "Presenter" })).toContainText("Story");
    await expect(page.getByText("View only")).toBeHidden();
    await expect(page.locator("[data-viewfinder]")).toBeVisible(); // clients get the camera look by default
    await page.waitForTimeout(1200);

    await page.mouse.move(320, 400);
    await page.mouse.down();
    await page.mouse.move(80, 410, { steps: 6 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText("2 / 2");
    await expect(page.getByRole("toolbar", { name: "Presenter" })).toContainText("Locations");

    await page.getByRole("button", { name: "Exit presenter" }).click();
    await expect(page.getByText("View only")).toBeVisible();
  });

  test("without ?present=1 a one-time hint teaches panning; one Present button starts the presenter", async ({ page }) => {
    await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ json: SNAPSHOT }));
    await page.goto(`/s/${TOKEN}`);
    const hint = page.getByRole("status").filter({ hasText: "Drag to pan" });
    await expect(hint).toBeVisible();
    await expect(page.getByRole("button", { name: "Present" })).toHaveCount(1);
    await page.getByRole("button", { name: "Present" }).click();
    await expect(counter(page)).toHaveText("1 / 2");
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(page.locator("[data-el-id='n1']")).toBeVisible();
    await expect(page.getByText("Drag to pan")).toHaveCount(0);
  });
});
