import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Use a locally installed Chromium-based browser when Playwright's own build is not downloaded.
const localChromium = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
].find(existsSync);
const port = Number(process.env.E2E_PORT ?? 3200);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PW_USE_BUNDLED ? {} : localChromium ? { executablePath: localChromium } : {},
  },
  webServer: {
    command: `npm run dev -- -p ${port}`,
    port,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
