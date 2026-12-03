import { expect, test, type Page } from "@playwright/test";
import { openFieldDay } from "./fieldDay";

const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });

test("⌘K → note → Enter creates one note", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("New project title").fill(`E2E palette ${Date.now()}`);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette(page)).toBeVisible();
  const input = page.getByRole("combobox", { name: "Search commands" });
  await expect(input).toBeFocused();
  await input.fill("note");
  await expect(palette(page).getByRole("option", { selected: true })).toHaveText(/Create note/);
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(page.locator("[data-el-id]")).toHaveCount(1);
  await page.keyboard.type("From the palette");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-el-id]")).toContainText("From the palette");

  // Esc closes without running anything; the shyft:open-palette event opens it too.
  await page.evaluate(() => window.dispatchEvent(new Event("shyft:open-palette")));
  await expect(palette(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  await expect(page.locator("[data-el-id]")).toHaveCount(1);
});

test("Go to Look brings that section into view", async ({ page }) => {
  await openFieldDay(page);
  const go = async (q: string) => {
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill(q);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1300);
  };
  await go("shoot day");
  const look = page.locator("[data-el-id]", { hasText: "01 · Story & look" }).first();
  await go("go to look");
  const vp = (await page.locator("[data-canvas-viewport]").boundingBox())!;
  const box = (await look.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(vp.x - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.x + vp.width + 1);
  expect(box.width).toBeGreaterThan(vp.width * 0.5);
});
