import { expect, type Page } from "@playwright/test";

export async function openFieldDay(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Example board" }).click();
  await expect(page.locator("[data-el-id]", { hasText: "01 · Story & look" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800); // initial camera flight
}
