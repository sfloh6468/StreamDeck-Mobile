import { test as base, expect, type Page } from "@playwright/test";
import { fork } from "node:child_process";

const test = base.extend<{ appUrl: string }>({
  appUrl: async ({}, use) => {
    const child = fork("tests/browser/fixture-server.ts", {
      execArgv: ["--import", "tsx"],
      env: { PATH: process.env.PATH, NODE_ENV: "test" },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    let logs = "";
    child.stderr?.on("data", data => logs += data);
    try {
      const port = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Fixture startup timed out: ${logs}`)), 15000);
        child.once("message", (m: any) => { clearTimeout(timer); resolve(m.port); });
        child.once("exit", code => { clearTimeout(timer); reject(new Error(`Fixture exited ${code}: ${logs}`)); });
      });
      await use(`http://127.0.0.1:${port}`);
    } finally {
      child.kill("SIGKILL"); // All accounts, sessions and mutations disappear with this process.
      await new Promise<void>(resolve => child.exitCode !== null || child.signalCode !== null ? resolve() : child.once("exit", () => resolve()));
    }
  },
});

async function login(page: Page, url: string, username: string) {
  await page.goto(url);
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-password").fill("fixture-only");
  await page.getByTestId("button-login").click();
  await expect(page.getByTestId("button-logout")).toBeVisible();
}
async function library(page: Page) {
  await page.getByTestId("button-language-English").click();
  await page.getByTestId("button-category-Musical").click();
}

test("manager can save an email, opt out and keep the setting after reload", async ({ page, appUrl }) => {
  await login(page, `${appUrl}/?view=manager`, "manager");
  const settings = page.getByRole("region", { name: "Video health emails" });
  await expect(settings).toBeVisible();
  await expect(settings.getByText(/Email delivery is not configured/)).toBeVisible();
  const email = settings.getByLabel("Manager email");
  const enabled = settings.getByLabel("Email me when videos go unavailable");
  await email.fill("manager@example.com");
  await enabled.uncheck();
  await settings.getByRole("button", { name: "Save email preferences" }).click();
  await expect(page.getByText("Email preferences saved").first()).toBeVisible();
  await page.reload();
  await expect(email).toHaveValue("manager@example.com");
  await expect(enabled).not.toBeChecked();
  await enabled.check();
  await settings.getByRole("button", { name: "Save email preferences" }).click();
  await expect(page.getByText("Email preferences saved").first()).toBeVisible();
  await page.reload();
  await expect(enabled).toBeChecked();
  await expect(page.getByRole("heading", { name: "Select a User Account" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
async function fits(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("bulk outcomes, explicit approval, shared guests and playback destination", async ({ page, browser, appUrl }) => {
  // This journey repeats keyboard/player checks across three authenticated browsers.
  test.setTimeout(90_000);
  const guestContexts = await Promise.all(["owner", "shared", "room"].map(() => browser.newContext({ viewport: page.viewportSize()! })));
  try {
    const guests = await Promise.all(guestContexts.map(c => c.newPage()));
    for (const [i, guest] of guests.entries()) {
      await login(guest, appUrl, ["owner", "shared", "room"][i]);
      await library(guest);
      await expect(guest.getByTestId("card-video-10")).toBeVisible();
      await expect(guest.getByTestId("card-video-7")).toHaveCount(0);
      expect((await guest.request.patch(`${appUrl}/api/videos/manage/7`, { data: { youtubeUrl: "https://youtu.be/replace0001" } })).status()).toBe(403);
    }
    expect((await page.request.get(`${appUrl}/api/videos/manage/7/url-suggestions`)).status()).toBe(403);
    await login(page, appUrl, "manager");
    await page.getByTestId("button-bulk-retry-all").click();
    await expect(page.getByTestId("stat-unknown")).toContainText("1");
    await expect(page.getByTestId("stat-still-broken")).toContainText("1");
    await expect(page.getByTestId("health-result-2-9")).toContainText("Available");
    await expect(page.getByTestId("health-result-2-8")).toContainText("Verification unknown");
    await fits(page, "button-result-replace-2-7");
    await page.getByTestId("button-result-replace-2-7").click();
    await page.getByTestId("button-suggestion-7-replace0001").click();
    await expect(page.getByTestId("input-replace-url-7")).toHaveValue("https://www.youtube.com/watch?v=replace0001");
    await fits(page, "input-replace-url-7");
    const storedUrl = async () => (await (await page.request.get(`${appUrl}/api/videos/user/2`)).json()).find((v: any) => v.id === 7)?.youtubeUrl;
    // Selection and cancellation must never issue an implicit save.
    await expect.poll(storedUrl).toBe("https://youtu.be/broken00001");
    await page.getByTestId("button-cancel-replace-7").click();
    await expect.poll(storedUrl).toBe("https://youtu.be/broken00001");
    await page.getByTestId("button-replace-url-7").click();
    await page.getByTestId("button-suggestion-7-replace0001").click();
    await page.getByTestId("button-save-replace-7").click();
    await expect(page.getByTestId("replace-url-editor-7")).toHaveCount(0);
    await expect.poll(storedUrl).toBe("https://www.youtube.com/watch?v=replace0001");
    for (const guest of guests) {
      await guest.reload();
      await library(guest);
      await expect(guest.getByTestId("card-video-7")).toBeVisible();
      await expect(guest.getByTestId("card-video-8")).toHaveCount(0);
      await fits(guest, "card-video-7");
      // Verify embedding without claiming actual provider playback.
      await guest.context().route("https://www.youtube-nocookie.com/**", route => route.fulfill({ body: "Embedded provider fixture", contentType: "text/html" }));
      await guest.context().route("https://www.youtube.com/**", route => route.fulfill({ body: "External player destination", contentType: "text/html" }));
      const pageCount = guest.context().pages().length;
      await guest.getByTestId("card-video-7").click();
      const dialog = guest.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const iframe = dialog.locator("iframe");
      await expect(iframe).toHaveAttribute("src", /https:\/\/www\.youtube-nocookie\.com\/embed\/replace0001\?/);
      await expect(iframe).toHaveAttribute("src", /playsinline=1/);
      await expect(iframe).toHaveAttribute("allowfullscreen", "");
      expect(guest.context().pages().length).toBe(pageCount);
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(guest.viewportSize()!.width + 1);
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect(guest.locator("iframe")).toHaveCount(0);
      await expect(guest.getByTestId("card-video-7")).toBeFocused();
      await guest.getByTestId("card-video-7").press("Enter");
      await expect(dialog).toBeVisible();
      // Only the explicit fallback link may open a new tab.
      const popupPromise = guest.waitForEvent("popup");
      await dialog.getByRole("link").click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL("https://www.youtube.com/watch?v=replace0001");
      await popup.close();
      await guest.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await guest.getByTestId("card-video-7").press("Space");
      await expect(dialog).toBeVisible();
      await guest.keyboard.press("Escape");
    }
  } finally {
    await Promise.all(guestContexts.map(c => c.close()));
  }
});

test("search failure, retry, save errors and unknown replacement remain explicit", async ({ page, appUrl }) => {
  await login(page, appUrl, "manager");
  await page.getByTestId("button-select-user-2").click();
  await page.route("**/api/videos/manage/7/url-suggestions", route => route.fulfill({ status: 502, json: { message: "YouTube quota exhausted" } }));
  await page.getByTestId("button-replace-url-7").click();
  await expect(page.getByTestId("suggestions-error-7")).toContainText("quota exhausted");
  await fits(page, "suggestions-error-7");
  await page.unroute("**/api/videos/manage/7/url-suggestions");
  await page.getByTestId("button-retry-suggestions-7").click();
  await expect(page.getByTestId("suggestions-list-7")).toBeVisible();
  await page.getByTestId("input-replace-url-7").fill("https://youtube.com.evil.test/watch?v=replace0001");
  await page.getByTestId("button-save-replace-7").click();
  await expect(page.getByText('400: {"message":"Enter a valid YouTube or Dailymotion video URL."}', { exact: true })).toBeVisible();
  await expect(page.getByTestId("replace-url-editor-7")).toBeVisible();
  await page.getByTestId("input-replace-url-7").fill("https://youtu.be/unknown0001");
  await page.getByTestId("button-save-replace-7").click();
  await expect(page.getByTestId("video-health-reason-7")).toContainText("Unknown");
  await expect(page.getByTestId("badge-unavailable-7")).toBeVisible();
  await page.getByTestId("button-logout").click();
  await login(page, appUrl, "shared");
  await library(page);
  await expect(page.getByTestId("card-video-10")).toBeVisible();
  await expect(page.getByTestId("card-video-7")).toHaveCount(0);
});

test("bulk and save failures preserve data; empty suggestions permit manual recovery", async ({ page, appUrl }) => {
  await login(page, appUrl, "manager");
  await page.route("**/api/videos/health-check-all-unavailable", route => route.fulfill({ status: 503, json: { message: "Fixture bulk failure" } }));
  await page.getByTestId("button-bulk-retry-all").click();
  await expect(page.getByText('503: {"message":"Fixture bulk failure"}', { exact: true })).toBeVisible();
  await expect(page.getByTestId("button-bulk-retry-all")).toBeEnabled();
  await page.getByTestId("button-select-user-2").click();
  await page.route("**/api/videos/manage/7/url-suggestions", route => route.fulfill({ json: [] }));
  await page.getByTestId("button-replace-url-7").click();
  await expect(page.getByTestId("suggestions-empty-7")).toBeVisible();
  await page.getByTestId("input-replace-url-7").fill("https://youtu.be/replace0001");
  await page.route("**/api/videos/manage/7", route => route.fulfill({ status: 503, json: { message: "Fixture save failure" } }));
  await page.getByTestId("button-save-replace-7").click();
  await expect(page.getByText('503: {"message":"Fixture save failure"}', { exact: true })).toBeVisible();
  await expect(page.getByTestId("input-replace-url-7")).toHaveValue("https://youtu.be/replace0001");
  await expect(page.getByTestId("badge-unavailable-7")).toBeVisible();
  const records = await (await page.request.get(`${appUrl}/api/videos/user/2`)).json();
  expect(records.find((v: any) => v.id === 7).youtubeUrl).toBe("https://youtu.be/broken00001");
  await page.unroute("**/api/videos/manage/7");
  await page.getByTestId("button-save-replace-7").click();
  await expect(page.getByTestId("replace-url-editor-7")).toHaveCount(0);
  await expect(page.getByTestId("badge-unavailable-7")).toHaveCount(0);
});
