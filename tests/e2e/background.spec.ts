import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const layerImg = (page: Page) => page.locator("[data-project-background] img");
const dimOpacity = (page: Page) =>
  page.locator("[data-bg-dim]").evaluate((el) => Number((el as HTMLElement).style.opacity));

/** Drags a range input's thumb from its current value to a fraction of its track, in several moves. */
async function dragSlider(page: Page, name: string, toFraction: number) {
  const slider = page.getByRole("slider", { name });
  const box = (await slider.boundingBox())!;
  const value = Number(await slider.inputValue());
  const max = Number(await slider.getAttribute("max"));
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + (box.width * value) / max, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * toFraction, y, { steps: 8 });
  await page.mouse.up();
}

test("project background: pick, adjust, persist, undo as one step, remove", async ({ page }) => {
  await newProject(page, `E2E bg ${Date.now()}`);
  await page.getByRole("button", { name: "Board background" }).click();
  const panel = page.getByRole("dialog", { name: "Board background" });
  await expect(panel).toBeVisible();

  await panel.locator('[data-texture-id="studio-smoke"]').click();
  await expect(layerImg(page)).toHaveCount(1);
  await expect(layerImg(page)).toHaveCSS("opacity", "1");
  expect(await dimOpacity(page)).toBeCloseTo(0.55);

  await dragSlider(page, "Darken", 0.2);
  const dragged = await dimOpacity(page);
  expect(dragged).toBeLessThan(0.3);

  // ⌘Z right after the drag undoes the whole drag in one step.
  await page.keyboard.press("Meta+z");
  await expect.poll(() => dimOpacity(page)).toBeCloseTo(0.55);
  await page.keyboard.press("Meta+Shift+z");
  await expect.poll(() => dimOpacity(page)).toBeCloseTo(dragged);

  // Escape closes the panel; the background persists across reload.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(layerImg(page)).toHaveCount(1);
  expect(await dimOpacity(page)).toBeCloseTo(dragged);

  await page.getByRole("button", { name: "Board background" }).click();
  await panel.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("[data-project-background]")).toHaveCount(0);
});

test("remote textures (Pinterest board + Poly Haven) import through the proxy", async ({ page }) => {
  test.skip(!!process.env.E2E_OFFLINE, "needs network");
  await newProject(page, `E2E bg remote ${Date.now()}`);
  await page.getByRole("button", { name: "Board background" }).click();
  const panel = page.getByRole("dialog", { name: "Board background" });
  for (const tab of ["My board", "Materials"]) {
    await panel.getByRole("tab", { name: tab }).click();
    const tile = panel.locator("[data-texture-id]").first();
    const id = await tile.getAttribute("data-texture-id");
    await tile.click();
    await expect(panel.locator(`[data-texture-id="${id}"]`)).toHaveAttribute("aria-pressed", "true", {
      timeout: 30_000,
    });
    await expect(layerImg(page).last()).toHaveCSS("opacity", "1");
  }
});
