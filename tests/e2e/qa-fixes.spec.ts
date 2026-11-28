import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}
const cards = (page: Page) => page.locator("[data-el-id]");
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Add elements" });

test("double-clicking a card edits it instead of creating a new one", async ({ page }) => {
  await newProject(page, `QA dbl ${Date.now()}`);
  await toolbar(page).getByRole("button", { name: /^Note/ }).click();
  await page.keyboard.type("First");
  await page.keyboard.press("Escape");
  await cards(page).first().dblclick();
  await page.keyboard.type(" edited");
  await page.keyboard.press("Escape");
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("First edited");
});

test("empty notes disappear when editing ends; locked cards survive delete", async ({ page }) => {
  await newProject(page, `QA lock ${Date.now()}`);
  await toolbar(page).getByRole("button", { name: /^Note/ }).click();
  await page.keyboard.press("Escape");
  await expect(cards(page)).toHaveCount(0);

  await toolbar(page).getByRole("button", { name: /^Note/ }).click();
  await page.keyboard.type("Keep me");
  await page.keyboard.press("Escape");
  await cards(page).first().click();
  await page.keyboard.press("Meta+l");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(cards(page)).toHaveCount(1);
});

test("checklist: one item per line, ticked on the canvas, persisted", async ({ page }) => {
  await newProject(page, `QA check ${Date.now()}`);
  await toolbar(page)
    .getByRole("button", { name: /^Checklist/ })
    .click();
  await page.keyboard.type("Batteries\nND filters\nSlider");
  await page.keyboard.press("Escape");
  const box = page.getByRole("checkbox", { name: "ND filters" });
  await box.click();
  await expect(box).toHaveAttribute("aria-checked", "true");
  await expect(cards(page).first()).toContainText("1/3");
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "ND filters" })).toHaveAttribute("aria-checked", "true");
});

test("rename from the header, then delete from the list", async ({ page }) => {
  const title = `QA rename ${Date.now()}`;
  await newProject(page, title);
  await page.getByRole("button", { name: title }).click();
  await page.getByLabel("Project title", { exact: true }).fill(`${title} v2`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: `${title} v2` })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: `${title} v2` });
  await row.hover();
  await row.getByRole("button", { name: `Delete project ${title} v2` }).click();
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `${title} v2` })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(`${title} v2`)).toHaveCount(0);
});
