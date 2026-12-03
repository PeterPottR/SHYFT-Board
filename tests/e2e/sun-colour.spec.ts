import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const addBar = (page: Page) => page.getByRole("toolbar", { name: "Add elements" });

test("sun clock: presets change the times, the hand drags and undoes", async ({ page }) => {
  await newProject(page, `E2E sun ${Date.now()}`);
  await addBar(page).getByRole("button", { name: /Film/ }).click(); // film tools live in the Film ▾ group
  await addBar(page).getByRole("button", { name: /^Sun clock/ }).click();

  // New card opens in its form.
  await page.getByLabel("Location preset").selectOption({ label: "Budapest" });
  await page.getByLabel("Date").fill("2026-06-21");
  await page.getByRole("button", { name: "Done" }).click();
  const times = page.getByTestId("sun-times");
  await expect(times).toContainText("↑04:46");
  await expect(times).toContainText("↓20:44");

  await page.locator('[data-el-id] svg[role="img"]').dblclick();
  await page.getByLabel("Location preset").selectOption({ label: "Monaco" });
  await page.getByLabel("Date").fill("2026-12-21");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(times).toContainText("↑08:00");
  await expect(times).toContainText("↓16:55");

  // Drag the hand from 17:00 to the top of the dial (noon): the sun swings to the south.
  const hand = page.getByRole("slider", { name: "Sun clock time" });
  await expect(hand).toHaveAttribute("aria-valuetext", "17:00");
  const readout = page.getByTestId("sun-readout");
  const before = await readout.textContent();
  const dial = await page.locator('[data-el-id] svg[role="img"]').boundingBox();
  const knob = await hand.locator("circle").nth(1).boundingBox();
  await page.mouse.move(knob!.x + knob!.width / 2, knob!.y + knob!.height / 2);
  await page.mouse.down();
  await page.mouse.move(dial!.x + dial!.width / 2 + 10, dial!.y + 20, { steps: 8 });
  await page.mouse.move(dial!.x + dial!.width / 2, dial!.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(hand).toHaveAttribute("aria-valuetext", "12:00");
  await expect(readout).not.toHaveText(before!);
  const az = Number((await readout.textContent())!.match(/Az (\d+)/)![1]);
  // Monaco solar noon is 12:28 CET, so at 12:00 the sun is just east of south.
  expect(az).toBeGreaterThan(165);
  expect(az).toBeLessThan(180);

  // The card did not move with the hand drag; one undo restores the time.
  await page.keyboard.press("Meta+z");
  await expect(hand).toHaveAttribute("aria-valuetext", "17:00");
  await expect(readout).toHaveText(before!);
});

async function dropImage(page: Page, colors: string[], fx: number, name: string) {
  await page.evaluate(
    async ({ colors, fx, name }) => {
      const c = new OffscreenCanvas(500, 300);
      const ctx = c.getContext("2d")!;
      colors.forEach((fill, i) => {
        ctx.fillStyle = fill;
        ctx.fillRect(i * 100, 0, 100, 300);
      });
      const dt = new DataTransfer();
      dt.items.add(new File([await c.convertToBlob({ type: "image/png" })], name, { type: "image/png" }));
      const vp = document.querySelector("[data-canvas-viewport]")!;
      const r = vp.getBoundingClientRect();
      vp.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: dt,
          clientX: r.left + r.width * fx,
          clientY: r.top + 140,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { colors, fx, name },
  );
}

test("colour script: selected images become tiles in one undo step", async ({ page }) => {
  await newProject(page, `E2E colour script ${Date.now()}`);
  await addBar(page).getByRole("button", { name: /Film/ }).click(); // film tools live in the Film ▾ group
  await addBar(page).getByRole("button", { name: /^Colour script/ }).click();
  await page.keyboard.press("Escape");
  const strip = page.locator("[data-el-id]").filter({ has: page.getByText("From selected images") });
  await expect(strip).toBeVisible();

  const sets = [
    ["#c0392b", "#2e86de", "#27ae60", "#f1c40f", "#8e44ad"],
    ["#111111", "#eeeeee", "#e67e22", "#16a085", "#2c3e50"],
    ["#ff00aa", "#00ffcc", "#333399", "#ffcc00", "#996633"],
  ];
  for (const [i, fx] of [0.2, 0.5, 0.8].entries()) await dropImage(page, sets[i], fx, `scene-${i + 1}.png`);
  const imgs = page.locator("[data-el-id]:has(img)");
  await expect(imgs).toHaveCount(3);
  await expect(imgs.locator("img")).toHaveCount(3);

  await imgs.nth(0).click();
  await imgs.nth(1).click({ modifiers: ["Shift"] });
  await imgs.nth(2).click({ modifiers: ["Shift"] });
  await expect(page.getByRole("toolbar", { name: "Selection" }).getByText("3 selected")).toBeVisible();

  await strip.getByRole("button", { name: "From selected images" }).click();
  const tiles = strip.getByTestId("colour-tile");
  await expect(tiles).toHaveCount(3);
  // Labels follow x order; every tile carries 5 colours (3 bands + 2 dots).
  await expect(tiles.nth(0)).toContainText("scene-1");
  await expect(tiles.nth(2)).toContainText("scene-3");
  for (let i = 0; i < 3; i++) {
    await expect(tiles.nth(i).locator("input[type=color]")).toHaveCount(3);
    await expect(tiles.nth(i).locator("span.rounded-full")).toHaveCount(2);
  }

  await page.keyboard.press("Meta+z");
  await expect(tiles).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+z");
  await expect(tiles).toHaveCount(3);

  // Editing mode: reorder moves scene-3 to the front.
  await strip.dblclick({ position: { x: 20, y: 10 } });
  await strip.getByRole("button", { name: "Move tile 3 left" }).click();
  await strip.getByRole("button", { name: "Move tile 2 left" }).click();
  await expect(strip.getByLabel("Tile 1 label")).toHaveValue("scene-3");
});
