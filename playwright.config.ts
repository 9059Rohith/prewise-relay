import { defineConfig, devices } from "@playwright/test";

const external = process.env.RELAY_TEST_URL;
const baseURL = external || "http://127.0.0.1:3218";
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 90000,
  expect: { timeout: 20000 },
  workers: 1,
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: external
    ? undefined
    : {
        command: "npm run start -- --hostname 127.0.0.1 --port 3218",
        url: baseURL,
        env: {
          RELAY_DATA_DIR: "memory://",
          DATABASE_URL: "",
          SESSION_SECRET: "ephemeral-browser-test-session",
        },
      },
});
