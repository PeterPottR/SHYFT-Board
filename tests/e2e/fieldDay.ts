import { expect, type Page } from "@playwright/test";

export async function openFieldDay(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Example board" }).click();
  await expect(page.locator("[data-el-id]", { hasText: "01 · Story & look" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800); // initial camera flight
}

/** Opens the tool wheel (⌘ + right-click, released without a flick so it stays open) at the board centre. */
export async function openTools(page: Page) {
  const r = (await page.locator("[data-canvas-viewport]").boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.keyboard.down("Meta");
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.keyboard.up("Meta");
  const wheel = page.getByRole("menu", { name: "Tools" });
  await expect(wheel.getByRole("menuitem").first()).toBeVisible(); // the menu itself is a zero-size anchor
  // Items burst out of the hub with a stagger; click only once they have landed.
  await wheel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  return wheel;
}

/** Adds a card from the tool wheel. */
export async function addTool(page: Page, name: RegExp | string) {
  await (await openTools(page)).getByRole("menuitem", { name }).click();
}
