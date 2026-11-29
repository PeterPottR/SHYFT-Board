import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const cards = (page: Page) => page.locator("[data-el-id]");
const selectionBar = (page: Page) => page.getByRole("toolbar", { name: "Selection" });

test("text colour on a note: one undoable step that persists", async ({ page }) => {
  await newProject(page, `E2E text colour ${Date.now()}`);
  await page.getByRole("toolbar", { name: "Add elements" }).getByRole("button", { name: /^Note/ }).click();
  await page.keyboard.type("Warm key light");
  await page.keyboard.press("Escape");
  const text = cards(page).getByText("Warm key light");
  const before = await text.evaluate((e) => getComputedStyle(e).color);

  await cards(page).first().click();
  const bar = selectionBar(page);
  const toggle = bar.getByRole("button", { name: "Text colour", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Text colour red" }).click();
  await expect(text).toHaveCSS("color", "rgb(229, 103, 94)");
  // Card tag colour is untouched in text mode.
  await expect(cards(page).first().locator("span.rounded-full.ring-2")).toHaveCount(0);

  // One undo step restores the default colour; redo brings it back.
  await page.keyboard.press("Meta+z");
  await expect(text).toHaveCSS("color", before);
  await page.keyboard.press("Meta+Shift+z");
  await expect(text).toHaveCSS("color", "rgb(229, 103, 94)");

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(cards(page).getByText("Warm key light")).toHaveCSS("color", "rgb(229, 103, 94)");
});

test("extract palette from an image creates 5 swatches in one undo step", async ({ page }) => {
  await newProject(page, `E2E palette ${Date.now()}`);
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(640, 360);
    const ctx = c.getContext("2d")!;
    [
      ["#c0392b", 0, 0],
      ["#2e86de", 320, 0],
      ["#27ae60", 0, 180],
      ["#f1c40f", 320, 180],
    ].forEach(([fill, x, y]) => {
      ctx.fillStyle = fill as string;
      ctx.fillRect(x as number, y as number, 320, 180);
    });
    const blob = await c.convertToBlob({ type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "grade.png", { type: "image/png" }));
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
  await expect(cards(page)).toHaveCount(1);
  await expect(selectionBar(page).getByText("1 selected")).toBeVisible();

  await selectionBar(page).getByRole("button", { name: "Extract palette" }).click();
  await expect(cards(page)).toHaveCount(6);
  await expect(selectionBar(page).getByText("5 selected")).toBeVisible();
  const labels = await page.getByLabel("Swatch colour").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(labels).toHaveLength(5);
  expect(new Set(labels).size).toBe(5);

  await page.keyboard.press("Meta+z");
  await expect(cards(page)).toHaveCount(1);
});
