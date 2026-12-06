import { expect, test, type Locator, type Page } from "@playwright/test";

async function newProject(page: Page) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(`Sides ${Date.now()}`);
  await page.getByRole("button", { name: "Create project" }).click();
  return (await page.locator("[data-canvas-viewport]").boundingBox())!;
}

async function note(page: Page, x: number, y: number, text: string) {
  await page.mouse.dblclick(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  return page.locator("[data-el-id]", { hasText: text }).last();
}

/** Screen position of a handle on one side of a card. */
async function handle(card: Locator, side: "top" | "bottom" | "left" | "right") {
  await card.hover();
  const b = (await card.locator(`[data-conn-handle="${side}"]`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Start and end of the drawn line, in screen px. */
async function ends(page: Page) {
  return page.locator("[data-connector-id]").evaluate((p: SVGPathElement) => {
    const m = p.getScreenCTM()!;
    const at = (l: number) => {
      const q = p.getPointAtLength(l);
      return new DOMPoint(q.x, q.y).matrixTransform(m);
    };
    const a = at(0);
    const b = at(p.getTotalLength());
    return { from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } };
  });
}

test("a line keeps the sides it was drawn from and dropped on, even after the cards move", async ({ page }) => {
  const vp = await newProject(page);
  const from = await note(page, vp.x + 300, vp.y + 250, "Start");
  const to = await note(page, vp.x + 800, vp.y + 250, "Finish");

  // From the bottom handle of Start, dropped near the top edge of Finish (not its facing left side).
  const start = await handle(from, "bottom");
  const tb = (await to.boundingBox())!;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(tb.x + tb.width / 2, tb.y + 6, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("[data-connector-id]")).toHaveCount(1);

  const check = async () => {
    const e = await ends(page);
    const a = (await from.boundingBox())!;
    const b = (await to.boundingBox())!;
    expect(e.from.x).toBeCloseTo(a.x + a.width / 2, 0);
    expect(e.from.y).toBeCloseTo(a.y + a.height, 0); // bottom of Start
    expect(e.to.x).toBeCloseTo(b.x + b.width / 2, 0);
    expect(e.to.y).toBeCloseTo(b.y, 0); // top of Finish
  };
  await check();

  // Move Finish below-left of Start: auto routing would switch sides, the drawn ones stay.
  const fb = (await to.boundingBox())!;
  await page.mouse.move(fb.x + 20, fb.y + 20);
  await page.mouse.down();
  await page.mouse.move(fb.x - 600, fb.y + 300, { steps: 10 });
  await page.mouse.up();
  await check();
});

test("titles and sections take lines too", async ({ page }) => {
  const vp = await newProject(page);
  await page.mouse.move(vp.x + 300, vp.y + 200);
  await page.keyboard.press("h");
  await page.keyboard.type("Act one");
  await page.keyboard.press("Escape");
  const heading = page.locator("[data-el-id]", { hasText: "Act one" });
  const card = await note(page, vp.x + 900, vp.y + 450, "Beat");
  const start = await handle(heading, "right");
  const cb = (await card.boundingBox())!;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(cb.x + 4, cb.y + cb.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("[data-connector-id]")).toHaveCount(1);
});

test("shift + drag inside a section selects the cards in it and leaves the section", async ({ page }) => {
  const vp = await newProject(page);
  await page.mouse.move(vp.x + 700, vp.y + 420);
  await page.keyboard.press("s");
  await page.keyboard.press("Escape");
  const section = page.locator("[data-el-id]").first();
  const s = (await section.boundingBox())!;
  await note(page, s.x + 150, s.y + 200, "Inside A");
  await note(page, s.x + 450, s.y + 200, "Inside B");
  await page.keyboard.press("Escape");
  await page.mouse.click(vp.x + 30, vp.y + vp.height - 60); // clear selection
  const pos = () => section.evaluate((el) => (el as HTMLElement).style.transform);
  const before = await pos();

  await page.keyboard.down("Shift");
  await page.mouse.move(s.x + 40, s.y + 80);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width - 40, s.y + s.height - 40, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  // The section did not move (its box includes the edge handles, so compare its position, not its box).
  expect(await pos()).toBe(before);

  // Exactly the two notes are selected: deleting removes them and keeps the section.
  await page.keyboard.press("Backspace");
  await expect(page.locator("[data-el-id]", { hasText: "Inside" })).toHaveCount(0);
  await expect(page.locator("[data-el-id]")).toHaveCount(1);
});
