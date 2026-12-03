import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

// 4×3 red PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGM4oKAARww4OQDxpwwBoePZqAAAAABJRU5ErkJggg==",
  "base64",
);

test("shot frame: F creates it, aspect letterboxes, guides, uploaded image survives a reload", async ({ page }) => {
  await newProject(page, `E2E frame ${Date.now()}`);
  await page.mouse.move(700, 400);
  await page.keyboard.press("f");
  const card = page.locator("[data-el-id]");
  await expect(card).toHaveCount(1);
  // A new frame opens its field form; Esc shows the frame.
  await expect(page.getByLabel("Shot number")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toContainText("#1");
  await expect(card.locator("[data-shot-chips]")).toHaveText(/MS.*35mm\s*54°.*Static.*3s/);

  // The aspect chip cycles 16:9 → 2.39; the drawn frame matches the ratio within 1 %.
  await card.getByRole("button", { name: /Aspect 16:9/ }).click();
  await expect(card.getByRole("button", { name: /Aspect 2\.39/ })).toBeVisible();
  const box = (await card.locator("[data-frame-rect]").boundingBox())!;
  expect(Math.abs(box.width / box.height / 2.39 - 1)).toBeLessThan(0.01);

  // Edit mode: 9:16 guide + safe areas, 85 mm on Super 35, then an uploaded image.
  await card.click();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "9:16 guide" }).click();
  await page.getByRole("button", { name: "Safe areas" }).click();
  await page.getByLabel("Lens mm").fill("24");
  await page.getByLabel("Sensor").selectOption("S35");
  await page.getByLabel("Frame image file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: PNG });
  await page.keyboard.press("Escape");
  await expect(card.locator("[data-guide='9:16']")).toContainText("9:16");
  await expect(card.locator("[data-safe]")).toHaveCount(2);
  await expect(card.locator("[data-shot-chips]")).toContainText("24mm 55°");
  await expect(card.locator("svg image")).toHaveCount(1);

  await page.waitForTimeout(1200); // autosave debounce
  await page.reload();
  await expect(page.locator("[data-el-id] svg image")).toHaveCount(1);
  await expect(page.locator("[data-el-id] [data-guide='9:16']")).toBeVisible();

  // Undo still works on the board after the form session.
  await page
    .locator("[data-el-id]")
    .getByRole("button", { name: /Aspect 2\.39/ })
    .click();
  await expect(page.locator("[data-el-id]").getByRole("button", { name: /Aspect 1\.85/ })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("[data-el-id]").getByRole("button", { name: /Aspect 2\.39/ })).toBeVisible();
});

test("margin card: rate per creative day against target and floor, marked internal", async ({ page }) => {
  await newProject(page, `E2E margin ${Date.now()}`);
  await page.getByRole("toolbar", { name: "Add elements" }).getByRole("button", { name: /Film/ }).click(); // Film ▾ group
  await page
    .getByRole("toolbar", { name: "Add elements" })
    .getByRole("button", { name: /^Margin/ })
    .click();
  const card = page.locator("[data-el-id]");
  await expect(card).toHaveCount(1);
  await expect(card.locator("[data-internal]")).toBeVisible();
  // A new card opens its form straight away.
  await page.getByLabel("Fee").fill("9000");
  await page.getByLabel("Direct costs").fill("1000");
  await page.getByLabel("Shoot days").fill("8");
  await page.getByLabel("Target / day").fill("900");
  await page.keyboard.press("Escape");
  await expect(card).toContainText("Internal · never shared");
  await expect(card.locator("[data-margin-figure]")).toHaveText("€1,000");
  await expect(card.locator("[data-margin-status]")).toHaveAttribute("data-margin-status", "ok");

  await card.dblclick();
  await page.getByLabel("Floor / day").fill("1100");
  await page.keyboard.press("Escape");
  await expect(card.locator("[data-margin-status]")).toHaveAttribute("data-margin-status", "bad");
  await expect(card).toContainText("1 day over floor");

  // A new card is pre-filled with the last target and floor.
  await page.keyboard.press("Escape");
  await page.getByRole("toolbar", { name: "Add elements" }).getByRole("button", { name: /Film/ }).click(); // Film ▾ group
  await page
    .getByRole("toolbar", { name: "Add elements" })
    .getByRole("button", { name: /^Margin/ })
    .click();
  await expect(page.locator("[data-el-id]")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-el-id]").last()).toContainText("Target €900 · Floor €1,100");
});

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
    f1: { ...base, id: "f1", type: "shot-frame", x: 0, y: 0, w: 320, h: 240, content: { number: "12", size: "CU" } },
    // An old or tampered snapshot that still carries an internal card: the viewer must drop it.
    m1: { ...base, id: "m1", type: "margin", x: 400, y: 0, w: 280, h: 220, content: { fee: 9000, targetPerDay: 900 } },
  },
  connectors: {
    k1: {
      id: "k1",
      projectId: "prj_1",
      boardId: "brd_1",
      fromId: "f1",
      toId: "m1",
      style: "solid",
      curved: true,
      label: "",
      createdBy: "user",
      createdAt: T,
      updatedAt: T,
    },
  },
  comments: {},
  scenes: {},
  shots: {},
  scriptVersions: {},
  shootDays: {},
  gearProfiles: {},
};

test("a share link shows shot frames read-only and never a margin card", async ({ page }) => {
  await page.route("**/board-shares/**/board.json*", (r) => r.fulfill({ json: SNAPSHOT }));
  await page.goto(`/s/${TOKEN}`);
  const frame = page.locator("[data-el-id='f1']");
  await expect(frame).toContainText("#12");
  await expect(frame.getByRole("button", { name: /Aspect 16:9/ })).toBeDisabled();
  await expect(frame).not.toContainText("Drop a frame grab");
  await expect(page.locator("[data-el-id='m1']")).toHaveCount(0);
  await expect(page.locator("[data-internal]")).toHaveCount(0);
  await expect(page.getByText("never shared")).toHaveCount(0);
});
