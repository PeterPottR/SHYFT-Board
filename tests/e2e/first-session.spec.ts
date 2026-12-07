import { expect, test, type Page } from "@playwright/test";
import { openTools } from "./fieldDay";

const zoomLevel = (page: Page) => page.getByRole("button", { name: "Zoom level" });
// The list stays mounted (hidden) under cacheComponents, so pick the visible wordmark.
const home = (page: Page) => page.getByLabel("SHYFT Board home").locator("visible=true");
const zoomPercent = async (page: Page) => parseInt((await zoomLevel(page).textContent()) ?? "0", 10);

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

async function dropImage(page: Page) {
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(320, 180);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(0, 0, 160, 180);
    ctx.fillStyle = "#2e86de";
    ctx.fillRect(160, 0, 160, 180);
    const dt = new DataTransfer();
    dt.items.add(new File([await c.convertToBlob({ type: "image/png" })], "ref.png", { type: "image/png" }));
    const vp = document.querySelector("[data-canvas-viewport]")!;
    const r = vp.getBoundingClientRect();
    vp.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: dt,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 3,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.locator("[data-el-id] img").first()).toBeVisible();
}

test("a second project can be created after going back to the list", async ({ page }) => {
  await newProject(page, `E2E first A ${Date.now()}`);
  await home(page).click();
  const input = page.getByLabel("New project title");
  await expect(input).toHaveValue("");
  const b = `E2E first B ${Date.now()}`;
  await input.fill(b);
  await input.press("Enter");
  await expect(page.locator("header button[title='Rename project']").locator("visible=true")).toHaveText(b);
});

test("the example button resets after going back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Example board" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible({ timeout: 30_000 });
  await home(page).click();
  const button = page.getByRole("button", { name: "+ Example board" });
  await expect(button).toBeEnabled();
  await expect(button).toHaveText("+ Example board");
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`Field Day opens readable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "+ Example board" }).click();
    await expect(page.locator("[data-canvas-viewport]")).toBeVisible({ timeout: 30_000 });
    expect(await zoomPercent(page)).toBeGreaterThanOrEqual(50);
    // The first section's title is on screen.
    await expect(page.locator("[data-el-id]").getByText("01 · Story & look")).toBeInViewport();
  });
}

test("phone selection toolbar never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newProject(page, `E2E phone bar ${Date.now()}`);
  await dropImage(page);
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar.getByRole("button", { name: "Extract palette" })).toBeVisible();
  for (const el of [bar, bar.locator("> div").first()]) {
    const { sw, cw } = await el.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
    expect(sw).toBeLessThanOrEqual(cw);
  }
  const box = (await bar.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  for (const name of ["Colour", "Extract palette", "Duplicate", "Delete", "More actions"]) {
    const b = (await bar.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(43.5); // sub-pixel layout rounding;
  }
  await bar.getByRole("button", { name: "More actions" }).click();
  await expect(bar.getByRole("button", { name: "Lock" })).toBeVisible();
});

test("? opens the shortcut sheet with every creation shortcut", async ({ page }) => {
  await newProject(page, `E2E shortcuts ${Date.now()}`);
  // Every wheel tool advertises its key as "Label (K)"; all of them must be in the sheet.
  const titles = await (
    await openTools(page)
  )
    .locator("button[title$=')']")
    .evaluateAll((els) => els.map((e) => e.getAttribute("title")!.match(/\((\w)\)$/)?.[1]).filter(Boolean) as string[]);
  expect(titles.length).toBeGreaterThanOrEqual(8);
  await page.keyboard.press("Escape"); // close the wheel
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Create" })).toContainText("Tool wheel");
  // Core tools are under Create, the wheel's outer-ring film tools under Film.
  for (const key of titles) await expect(sheet.locator("kbd", { hasText: new RegExp(`^${key}$`) })).toHaveCount(1);
  // Keys typed while the sheet is open never create cards.
  await page.keyboard.press("n");
  await expect(page.locator("[data-el-id]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // The "?" button and the window event open it too.
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("shyft:open-shortcuts")));
  await expect(sheet).toBeVisible();
});

test("? works on a share link and shows navigation only", async ({ page }) => {
  const TOKEN = "TestShareToken0123456789";
  const T = "2026-01-01T00:00:00.000Z";
  await page.route("**/board-shares/**/board.json*", (r) =>
    r.fulfill({
      json: {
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
          },
        },
        boards: { brd_1: { id: "brd_1", projectId: "prj_1", parentBoardId: null, title: "x", createdAt: T, updatedAt: T } },
        elements: {},
        connectors: {},
        comments: {},
        scenes: {},
        shots: {},
        scriptVersions: {},
        shootDays: {},
        gearProfiles: {},
      },
    }),
  );
  await page.goto(`/s/${TOKEN}`);
  await expect(page.getByText("View only")).toBeVisible();
  await page.locator("[data-canvas-viewport]").click();
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet.getByRole("region", { name: "Navigate" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Create" })).toHaveCount(0);
});

test("a dismissed hint stays gone after a reload", async ({ page }) => {
  await newProject(page, `E2E hint ${Date.now()}`);
  await page.evaluate(() => localStorage.removeItem("shyft.hint.palette"));
  await dropImage(page);
  const tip = page.getByRole("note", { name: "Tip" });
  await expect(tip).toContainText("Palette");
  await tip.getByRole("button", { name: "Dismiss tip" }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await page.locator("[data-el-id]").first().click();
  await expect(page.getByRole("toolbar", { name: "Selection" })).toBeVisible();
  await expect(tip).toHaveCount(0);
});

test("the zoom readout is a menu: 100 % sets zoom to 1", async ({ page }) => {
  await newProject(page, `E2E zoom ${Date.now()}`);
  await page.getByLabel("Zoom out").click();
  await expect(zoomLevel(page)).toHaveText("80%");
  await zoomLevel(page).click();
  await page
    .getByRole("menu", { name: "Zoom" })
    .getByRole("menuitem", { name: /^100 %/ })
    .click();
  await expect(zoomLevel(page)).toHaveText("100%");
  await expect(page.getByRole("menu", { name: "Zoom" })).toHaveCount(0);
});
