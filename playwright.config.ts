import { defineConfig, devices } from "@playwright/test";

// Runs against a deployed site: BASE_URL=https://counter-tpn9.vercel.app npx playwright test
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  retries: 0,
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "off",
  },
  projects: [{ name: "iphone", use: { ...devices["iPhone 13"] } }],
});
