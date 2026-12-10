import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const box = async (page: Page, id: string) => (await page.locator(`[data-el-id="${id}"]`).boundingBox())!;

test("a section resizes from any corner and pushes its cards along", async ({ page }) => {
  await newProject(page, `E2E section ${Date.now()}`);
  const vp = (await page.locator("[data-canvas-viewport]").boundingBox())!;
  await page.mouse.move(vp.x + vp.width / 2, vp.y + vp.height / 2);
  await page.keyboard.press("s"); // section at the pointer
  await page.keyboard.press("Escape");
  await page.getByLabel("Zoom to fit").click();
  await page.waitForTimeout(400);
  const sectionId = (await page.locator("[data-el-id]").first().getAttribute("data-el-id"))!;
  let s = await box(page, sectionId);

  // A note dropped inside, near the left border.
  await page.mouse.move(s.x + 40, s.y + s.height / 2);
  await page.keyboard.press("n");
  await page.keyboard.type("Pushed");
  await page.keyboard.press("Escape");
  const note = page.locator("[data-el-id]", { hasText: "Pushed" });
  await expect(note).toHaveCount(1);
  // Land it inside the section (dragging it a little drops it into the frame).
  const n0 = (await note.boundingBox())!;
  await page.mouse.move(n0.x + 20, n0.y + 10);
  await page.mouse.down();
  await page.mouse.move(n0.x + 30, n0.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(400); // cards ease into place
  const before = (await note.boundingBox())!;

  // Select the section and drag its top-left corner far to the right: the note is pushed, not left outside.
  await page.locator(`[data-el-id="${sectionId}"]`).click({ position: { x: 30, y: 8 } });
  const handles = page.locator(`[data-resize-handle="${sectionId}"]`);
  await expect(handles).toHaveCount(4);
  const nw = (await page.getByLabel("Resize from top-left corner").boundingBox())!;
  await page.mouse.move(nw.x + nw.width / 2, nw.y + nw.height / 2);
  await page.mouse.down();
  await page.mouse.move(nw.x + 5000, nw.y + 60, { steps: 8 });
  await page.mouse.up();

  await page.waitForTimeout(400);
  s = await box(page, sectionId);
  const after = (await note.boundingBox())!;
  expect(after.x).toBeGreaterThan(before.x); // pushed by the left border
  expect(after.x).toBeGreaterThanOrEqual(s.x - 1);
  expect(after.x + after.width).toBeLessThanOrEqual(s.x + s.width + 1); // still inside: the frame stopped at its minimum
  expect(s.width).toBeGreaterThanOrEqual(after.width);

  // One undo restores both.
  await page.keyboard.press("Meta+z");
  await page.waitForTimeout(400);
  await expect.poll(async () => (await note.boundingBox())!.x).toBeCloseTo(before.x, 0);
});
