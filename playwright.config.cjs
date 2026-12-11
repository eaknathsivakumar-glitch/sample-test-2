const { defineConfig } = require("playwright/test");

module.exports = defineConfig({
  testDir: "./tests/boardly-lite/ui",
  testMatch: "**/*.spec.cjs",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
  },
  webServer: {
    command: "node tests/boardly-lite/support/static-server.cjs",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: false,
    timeout: 10_000,
  },
});
