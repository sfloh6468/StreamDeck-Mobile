import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

export default defineConfig({
  ...config,
  testDir: "./tests/browser-sessions",
  timeout: 90_000,
  outputDir: "generated-artifacts/browser-sessions",
});
