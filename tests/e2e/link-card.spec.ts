import { expect, test, type Page } from "@playwright/test";

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByLabel("New project title").fill(title);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator("[data-canvas-viewport]")).toBeVisible();
}

const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
  }, text);

test("pasting links creates video and web link cards", async ({ page }) => {
  await newProject(page, `E2E links ${Date.now()}`);
  const cards = page.locator("[data-el-id]");

  await paste(page, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect(cards).toHaveCount(1);
  const video = cards.first();
  const play = video.getByRole("button", { name: "Play YouTube video" });
  await expect(play).toBeVisible();
  await expect(video.locator("iframe")).toHaveCount(0); // no player until play is clicked
  await play.click();
  await expect(video.locator("iframe")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  await page.keyboard.press("Escape");
  await paste(page, "https://example.com");
  await expect(cards).toHaveCount(2);
  // Metadata may fail offline; the host shows either way.
  const web = cards.filter({ hasText: "example.com" });
  await expect(web).toHaveCount(1, { timeout: 10_000 });
  await expect(web.getByRole("link", { name: /Open/ })).toHaveAttribute("href", "https://example.com");

  // Shortcut "l" opens an empty link card in edit mode; Enter commits the url.
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await page.getByPlaceholder("Paste a YouTube, Vimeo, Instagram or web link").fill("https://vimeo.com/76979871");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Play Vimeo video" })).toBeVisible();

  // Instagram posts and reels: a portrait card that loads the official embed on click.
  await page.keyboard.press("Escape");
  await paste(page, "https://www.instagram.com/reel/C9q-Lm2OpqR/?igsh=abc");
  const igPlay = cards.filter({ has: page.getByRole("button", { name: "Open Instagram post" }) });
  await expect(igPlay).toHaveCount(1);
  const ig = page.locator(`[data-el-id="${await igPlay.getAttribute("data-el-id")}"]`); // the button goes away on play
  const box = (await ig.boundingBox())!;
  expect(box.height).toBeGreaterThan(box.width);
  await ig.getByRole("button", { name: "Open Instagram post" }).click();
  await expect(ig.locator("iframe")).toHaveAttribute("src", "https://www.instagram.com/reel/C9q-Lm2OpqR/embed/");
});
