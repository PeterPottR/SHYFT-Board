import { expect, test } from "@playwright/test";

test("connectors default to white and take a colour and thickness", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("New project title").fill(`Lines ${Date.now()}`);
  await page.getByRole("button", { name: "Create project" }).click();
  const vp = page.locator("[data-canvas-viewport]");
  const box = (await vp.boundingBox())!;
  for (const [x, text] of [[300, "From"], [800, "To"]] as const) {
    await page.mouse.dblclick(box.x + x, box.y + 300);
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
  }
  const from = page.locator("[data-el-id]", { hasText: "From" });
  const to = page.locator("[data-el-id]", { hasText: "To" });
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  // Drag from the right-edge handle of "From" onto "To".
  await from.hover();
  const handles = from.locator("[data-conn-handle]");
  let start = (await handles.first().boundingBox())!;
  for (let i = 0; i < 4; i++) {
    const h = (await handles.nth(i).boundingBox())!;
    if (h.x > start.x) start = h; // rightmost = right-edge handle
  }
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();

  const line = page.locator("[data-connector-id] + path");
  await expect(line).toHaveCount(1);
  await expect(line).toHaveAttribute("stroke", "var(--fg)");
  await expect(line).toHaveAttribute("stroke-width", "2");

  // Select the line at the midpoint between the cards.
  await page.locator("[data-connector-id]").click({ force: true });
  const bar = page.getByRole("toolbar", { name: "Connector" });
  await bar.getByRole("button", { name: "Line colour red" }).click();
  await bar.getByRole("button", { name: "Thick line" }).click();
  await page.keyboard.press("Escape");
  await page.mouse.click(box.x + 40, box.y + box.height - 120); // deselect
  await expect(line).not.toHaveAttribute("stroke", "var(--fg)");
  await expect(line).toHaveAttribute("stroke-width", "3.5");

  await page.keyboard.press("Meta+z");
  await expect(line).toHaveAttribute("stroke-width", "2");
});
