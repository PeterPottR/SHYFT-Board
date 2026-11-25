import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const cards = (page: Page) => page.locator("[data-el-id]");

test("create, edit, drag into a column, undo/redo, and persist across reload", async ({ page }) => {
  await newProject(page, `E2E ${Date.now()}`);
  const toolbar = page.getByRole("toolbar", { name: "Add elements" });

  await toolbar.getByRole("button", { name: /^Note/ }).click();
  await page.keyboard.type("Hero shot at golden hour");
  await page.keyboard.press("Escape");
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Hero shot at golden hour");

  await toolbar.getByRole("button", { name: /^Column/ }).click();
  await page.keyboard.press("Escape");
  await expect(cards(page)).toHaveCount(2);

  // Drag the note into the column.
  const note = cards(page).filter({ hasText: "Hero shot" });
  const column = cards(page).filter({ hasText: "Drop cards here" });
  const from = (await note.boundingBox())!;
  const to = (await column.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 70, { steps: 12 });
  await page.mouse.up();
  await expect(column).toHaveCount(0); // "Drop cards here" disappears once the column has a child
  await expect(page.locator("[data-el-id]", { hasText: "Column" })).toContainText("1");

  // Undo the drop, then redo it.
  await page.keyboard.press("Meta+z");
  await expect(page.locator("[data-el-id]", { hasText: "Drop cards here" })).toHaveCount(1);
  await page.keyboard.press("Meta+Shift+z");
  await expect(page.locator("[data-el-id]", { hasText: "Drop cards here" })).toHaveCount(0);

  // Autosave → reload → still there.
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).filter({ hasText: "Hero shot" })).toHaveCount(1);
});

test("marquee selection, delete and undo", async ({ page }) => {
  await newProject(page, `E2E marquee ${Date.now()}`);
  const vp = page.locator("[data-canvas-viewport]");
  const box = (await vp.boundingBox())!;
  for (const [x, y] of [
    [300, 300],
    [600, 300],
  ]) {
    await page.mouse.dblclick(box.x + x, box.y + y);
    await page.keyboard.type(`Note ${x}`);
    await page.keyboard.press("Escape");
  }
  await expect(cards(page)).toHaveCount(2);

  await page.mouse.move(box.x + 80, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 900, box.y + 520, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByText("2 selected")).toBeVisible();

  await page.keyboard.press("Backspace");
  await expect(cards(page)).toHaveCount(0);
  await page.keyboard.press("Meta+z");
  await expect(cards(page)).toHaveCount(2);
});

test("dropping an image file creates a progressive image card", async ({ page }) => {
  await newProject(page, `E2E image ${Date.now()}`);
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(640, 360);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#3a6ea5";
    ctx.fillRect(0, 0, 640, 360);
    const blob = await c.convertToBlob({ type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "reference.png", { type: "image/png" }));
    const vp = document.querySelector("[data-canvas-viewport]")!;
    const r = vp.getBoundingClientRect();
    vp.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: dt,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const img = page.locator("[data-el-id] img");
  await expect(img.first()).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await page.keyboard.press("Meta+z");
  await expect(cards(page)).toHaveCount(0);
});
