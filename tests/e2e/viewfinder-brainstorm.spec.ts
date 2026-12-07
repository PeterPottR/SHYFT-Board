import { expect, test, type Page } from "@playwright/test";
import { openFieldDay } from "./fieldDay";

const worldTransform = (page: Page) =>
  page.locator("[data-canvas-viewport] > div").first().evaluate((el) => (el as HTMLElement).style.transform);

test.describe("phone (390×844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); // touch: bottom toolbar, no wheel

  test("the Present button never covers the Film menu or the zoom controls", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("New project title").fill(`E2E mobile film ${Date.now()}`);
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
    await page.getByLabel("Zoom to fit").click(); // throws if another element intercepts the pointer
    const bar = page.getByRole("toolbar", { name: "Add elements" });
    await bar.getByRole("button", { name: /Film/ }).click();
    await bar.getByRole("button", { name: /^Margin/ }).click();
    await expect(page.locator("[data-el-id]")).toHaveCount(1);
    // A selected card: the selection toolbar owns the top edge, so Present steps aside.
    await page.keyboard.press("Escape"); // close the new card's form
    await page.locator("[data-el-id]").click({ position: { x: 8, y: 8 } });
    await expect(page.getByRole("toolbar", { name: "Selection" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Present" })).toBeHidden();
    await page.keyboard.press("Escape");
    // Icon-only, under the header, still a 44 px target.
    const present = (await page.getByRole("button", { name: "Present" }).boundingBox())!;
    expect(present.y).toBeLessThan(200);
    expect(present.width).toBeGreaterThanOrEqual(44);
  });
});

test("director's viewfinder: V toggles brackets + REC timecode over the slide, L letterboxes 2.39", async ({ page }) => {
  await openFieldDay(page);
  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("slide-counter")).toHaveText(/^1 \//);
  const vf = page.locator("[data-viewfinder]");
  await expect(vf).toHaveCount(0);
  await page.keyboard.press("v");
  await expect(vf).toBeVisible();
  await expect(vf).toContainText(/Sc 01 \/ \d\d/i);
  await expect(vf.locator("[data-timecode]")).toHaveText(/^\d\d:\d\d:\d\d:\d\d$/);
  await page.waitForTimeout(1200);

  // Slide (with its 10 px spotlight margin) stays clear of the presenter bar.
  const frame = (await vf.boundingBox())!;
  const bar = (await page.getByRole("toolbar", { name: "Presenter" }).boundingBox())!;
  expect(frame.y + frame.height).toBeLessThanOrEqual(bar.y);
  expect(frame.y).toBeGreaterThan(20); // labels above the frame have room

  const bars = vf.locator(":scope > div");
  await page.keyboard.press("l");
  await page.waitForTimeout(700);
  const top = (await bars.first().boundingBox())!;
  expect(Math.abs(frame.width / (frame.height - 2 * top.height) - 2.39)).toBeLessThan(0.05);

  await page.keyboard.press("v");
  await expect(vf).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("toolbar", { name: "Presenter" })).toHaveCount(0);
});

test("brainstorm: ⌘. spotlights the section, editing stays on, sprint counts down, Esc restores", async ({ page }) => {
  await openFieldDay(page);
  const before = await worldTransform(page);
  const note = page.locator("[data-el-id]", { hasText: "EDIT RHYTHM" }).first();
  await note.click();
  await page.keyboard.press("ControlOrMeta+.");
  const bar = page.getByRole("toolbar", { name: "Brainstorm" });
  await expect(bar).toContainText("01 · Story & look");
  await expect(page.locator("header:visible")).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Add elements" })).toBeHidden();
  await page.waitForTimeout(900);

  await bar.getByRole("button", { name: "5 minute sprint", exact: true }).click();
  await expect(page.getByTestId("sprint-clock")).toHaveText(/^00:0[45]:\d\d:\d\d$/);

  // Still editable: typing into the note changes it; Esc inside the editor only ends editing.
  await note.dblclick();
  await page.keyboard.press("End");
  await page.keyboard.type(" Brainstormed.");
  await page.keyboard.press("Escape");
  await expect(note).toContainText("Brainstormed.");
  await expect(bar).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(page.locator("header:visible")).toHaveCount(1);
  await page.waitForTimeout(900);
  expect(await worldTransform(page)).toBe(before);
});

test("palette groups film tools under Film and offers Brainstorm", async ({ page }) => {
  await openFieldDay(page);
  await page.keyboard.press("ControlOrMeta+k");
  const list = page.getByRole("listbox", { name: "Commands" });
  await expect(list.getByText("Film", { exact: true })).toBeVisible();
  await page.keyboard.type("brainstorm");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("toolbar", { name: "Brainstorm" })).toBeVisible();
  await page.getByRole("button", { name: "Exit brainstorm" }).click();
  await expect(page.getByRole("toolbar", { name: "Brainstorm" })).toHaveCount(0);
});
