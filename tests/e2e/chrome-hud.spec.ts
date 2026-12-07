import { expect, test } from "@playwright/test";
import { openTools, openFieldDay } from "./fieldDay";

test.describe("desktop chrome", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("slate follows the scene; film strip flies to a section; both hide while presenting", async ({ page }) => {
    await openFieldDay(page);
    const slate = page.getByTestId("slate");
    await expect(slate).toBeVisible();
    await expect(page.getByTestId("slate-scene")).toHaveText("01");
    await expect(page.getByTestId("slate-lens")).toHaveText(/^\d+$/);

    const frames = page.getByTestId("film-frame");
    expect(await frames.count()).toBeGreaterThanOrEqual(3);
    await frames.nth(1).click();
    await expect(page.getByTestId("slate-scene")).toHaveText("02", { timeout: 3000 });
    await expect(slate).toContainText(/set pieces/i);
    await expect(frames.nth(1)).toHaveAttribute("aria-current", "true");

    // Clicking the scene number cycles to the next scene.
    await page.waitForTimeout(1000);
    await slate.getByRole("button").click();
    await expect(page.getByTestId("slate-scene")).toHaveText("03", { timeout: 3000 });

    // A new card is a new take.
    const take = Number(await page.getByTestId("slate-take").textContent());
    await page.mouse.move(700, 450);
    await page.keyboard.press("n");
    await expect(page.getByTestId("slate-take")).toHaveText(String(take + 1));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Present" }).click();
    await expect(page.getByRole("toolbar", { name: "Presenter" })).toBeVisible();
    await expect(slate).toBeHidden();
    await expect(frames.first()).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(slate).toBeVisible();
  });

  test("shortcut sheet fits 1440×900 without scrolling and lists the film tools", async ({ page }) => {
    await openFieldDay(page);
    await page.keyboard.press("?");
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Keyboard shortcuts" })).toBeFocused();
    await expect(sheet.getByRole("region", { name: "Film" })).toContainText("Timeline");
    await expect(sheet.getByRole("region", { name: "Film" })).toContainText(/Sun clock, colour script, margin/);
    const fits = await sheet.evaluate((d) => d.scrollHeight <= d.clientHeight);
    expect(fits).toBe(true);
    await expect(sheet.getByText("Delete", { exact: true })).toBeInViewport();
  });

  test("toolbar has a labelled Search tile; background sliders fill only up to the thumb", async ({ page }) => {
    await openFieldDay(page);
    await expect((await openTools(page)).getByRole("menuitem", { name: "Command palette" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Board background" }).click();
    await page.locator("[data-texture-id]").nth(1).click();
    const blur = page.getByRole("slider", { name: "Blur" });
    await expect(blur).toBeEnabled();
    const pct = await blur.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--pct"));
    expect(pct).toMatch(/^\d+(\.\d+)?%$/);
  });
});

test.describe("phone chrome", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Film menu opens above the toolbar and its items are clickable; HUD extras stay off phones", async ({ page }) => {
    await openFieldDay(page);
    await expect(page.getByTestId("slate")).toBeHidden();
    await expect(page.getByTestId("film-frame").first()).toBeHidden();
    const cards = await page.locator("[data-el-id]").count();
    // Touch screens keep the bottom toolbar (no right-click for the tool wheel).
    await page.getByRole("toolbar", { name: "Add elements" }).getByRole("button", { name: "Film" }).click();
    // No force: fails if anything (zoom HUD, Present button) intercepts the pointer.
    await page.getByRole("menu", { name: "Film tools" }).getByRole("button", { name: "Margin" }).click({ timeout: 3000 });
    await expect(page.locator("[data-el-id]")).toHaveCount(cards + 1);
  });
});
