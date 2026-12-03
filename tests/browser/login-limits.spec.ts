import { test as base, expect, type Page } from "@playwright/test";
import { fork, type ChildProcess } from "node:child_process";

// The fixture server injects test-only limiters (registerRoutes refuses
// overrides outside NODE_ENV=test), so production limiters are never weakened
// and no database or production host is contacted.
type Mode = { kind: "open" } | { kind: "wait"; seconds: number } | { kind: "down" };
type Fixture = { url: string; setLimit: (limiter: "account" | "guest", mode: Mode) => Promise<void> };

const test = base.extend<{ app: Fixture }>({
  app: async ({}, use) => {
    const child: ChildProcess = fork("tests/browser/fixture-server.ts", {
      execArgv: ["--import", "tsx"],
      env: { PATH: process.env.PATH, NODE_ENV: "test", SERVICE_FIXTURE: "1", LIMIT_FIXTURE: "1" },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    try {
      const port = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Fixture startup timeout")), 15000);
        child.once("message", (m: any) => { clearTimeout(timer); resolve(m.port); });
        child.once("exit", () => { clearTimeout(timer); reject(new Error("Fixture exited")); });
      });
      let next = 0;
      const setLimit: Fixture["setLimit"] = (limiter, mode) => new Promise((resolve, reject) => {
        const id = ++next;
        const timer = setTimeout(() => reject(new Error("Limiter control timeout")), 5000);
        const onMessage = (m: any) => {
          if (m?.ack !== id) return;
          clearTimeout(timer); child.off("message", onMessage); resolve();
        };
        child.on("message", onMessage);
        child.send({ id, limit: limiter, mode });
      });
      await use({ url: `http://127.0.0.1:${port}`, setLimit });
    } finally {
      child.kill("SIGKILL");
      await new Promise<void>(r => child.exitCode !== null || child.signalCode !== null ? r() : child.once("exit", () => r()));
    }
  },
});

const ACCOUNT = { username: "owner", password: "fixture-only" };
const GUEST = { username: "001A", password: "Loh" }; // PMS room number + last name

async function submit(page: Page, creds: { username: string; password: string }) {
  await page.getByTestId("input-username").fill(creds.username);
  await page.getByTestId("input-password").fill(creds.password);
  await page.getByTestId("button-login").click();
}

/** The rejection must leave the visitor on the sign-in form with no session. */
async function expectStillSignedOut(page: Page, url: string) {
  await expect(page.getByTestId("text-login-title")).toBeVisible();
  await expect(page.getByTestId("button-logout")).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
  expect(await (await page.request.get(new URL("/api/auth/me", url).href)).json()).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function expectRecovered(page: Page) {
  await expect(page.getByTestId("text-login-retry")).toHaveText("You can try signing in again now.", { timeout: 10_000 });
  await expect(page.getByTestId("button-login")).toBeEnabled();
  await expect(page.getByTestId("button-login")).toHaveText(/Sign In/);
}

for (const [who, creds, limiter] of [["account", ACCOUNT, "account"], ["legacy guest", GUEST, "guest"]] as const) {
  test(`${who} sign-in limit shows a countdown, stays signed out, then recovers`, async ({ page, app }) => {
    await app.setLimit(limiter, { kind: "wait", seconds: 3 });
    await page.goto(app.url);
    const response = page.waitForResponse("**/api/auth/login");
    await submit(page, creds);
    const res = await response;
    expect(res.status()).toBe(429);
    expect(Number(res.headers()["retry-after"])).toBeGreaterThan(0);
    expect((await res.json()).retryAfter).toBeGreaterThan(0);

    const alert = page.getByTestId("alert-login-limited");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("Too many sign-in attempts");
    await expect(alert).toContainText("contact reception");
    await expect(alert).not.toContainText("{"); // no raw JSON or status codes
    await expect(alert).not.toContainText("429");
    await expect(page.getByTestId("text-login-retry")).toHaveText(/^Please wait [1-3] seconds?, then try again\.$/);
    await expect(page.getByTestId("button-login")).toBeDisabled();
    await expect(page.getByTestId("button-login")).toHaveText(/Try again in [1-3]s/);
    await expectStillSignedOut(page, app.url);

    // Pressing Enter during the countdown must not send another attempt.
    let extra = 0;
    page.on("request", r => { if (r.url().endsWith("/api/auth/login")) extra++; });
    await page.getByTestId("input-password").press("Enter");
    await page.waitForTimeout(300);
    expect(extra).toBe(0);

    // The server window expires at the same time; the next attempt succeeds.
    await expectRecovered(page);
    await page.getByTestId("button-login").click();
    await expect(page.getByTestId("button-logout")).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test(`${who} limiter outage (503) explains the wait without signing in`, async ({ page, app }) => {
    await page.clock.install();
    await app.setLimit(limiter, { kind: "down" });
    await page.goto(app.url);
    const response = page.waitForResponse("**/api/auth/login");
    await submit(page, creds);
    const res = await response;
    expect(res.status()).toBe(503);
    expect(res.headers()["retry-after"]).toBe("30");

    const alert = page.getByTestId("alert-login-limited");
    await expect(alert).toContainText("Sign-in is temporarily unavailable");
    await expect(page.getByTestId("text-login-retry")).toHaveText(/^Please wait (29|30) seconds, then try again\.$/);
    await expect(page.getByTestId("button-login")).toBeDisabled();
    await expectStillSignedOut(page, app.url);
    await page.reload();
    await expectStillSignedOut(page, app.url);

    // Limiter storage comes back; the 30 second wait elapses in the browser.
    await submit(page, creds);
    await expect(page.getByTestId("text-login-retry")).toHaveText(/^Please wait (29|30) seconds, then try again\.$/);
    await app.setLimit(limiter, { kind: "open" });
    await page.clock.fastForward(15_000);
    await expect(page.getByTestId("text-login-retry")).toHaveText(/^Please wait 1[3-5] seconds, then try again\.$/);
    await page.clock.fastForward(15_000);
    await expectRecovered(page);
    await page.getByTestId("button-login").click();
    await expect(page.getByTestId("button-logout")).toBeVisible();
  });
}

// Proxies or older servers may send only one of the two retry signals, or a
// non-JSON body. Responses are altered at the browser boundary only.
for (const variant of [
  { name: "Retry-After header only", status: 429, headers: { "Retry-After": "2" }, body: "Too Many Requests", wait: 2 },
  { name: "retryAfter body only", status: 429, headers: {}, body: JSON.stringify({ message: "Slow down", retryAfter: 2 }), wait: 2 },
  { name: "HTTP-date Retry-After", status: 429, headers: { "Retry-After": "DATE" }, body: "{}", wait: 2 },
  { name: "503 without a wait", status: 503, headers: {}, body: "Service Unavailable", wait: 0 },
]) {
  test(`legacy login ${variant.name} gives understandable guidance`, async ({ page, app }) => {
    await page.route("**/api/auth/login", route => route.fulfill({
      status: variant.status,
      contentType: variant.body.startsWith("{") ? "application/json" : "text/plain",
      headers: Object.fromEntries(Object.entries(variant.headers).map(([k, v]) =>
        [k, v === "DATE" ? new Date(Date.now() + 2500).toUTCString() : v])),
      body: variant.body,
    }));
    await page.goto(app.url);
    await submit(page, GUEST);
    const alert = page.getByTestId("alert-login-limited");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(variant.status === 503 ? "temporarily unavailable" : "Too many sign-in attempts");
    await expect(alert).not.toContainText(variant.body.slice(0, 8));
    await expectStillSignedOut(page, app.url);
    if (variant.wait) {
      await expect(page.getByTestId("text-login-retry")).toHaveText(/^Please wait [1-3] seconds?, then try again\.$/);
      await expect(page.getByTestId("button-login")).toBeDisabled();
      await expectRecovered(page);
    } else {
      await expect(page.getByTestId("text-login-retry")).toHaveText("Please wait a moment, then try again.");
      await expect(page.getByTestId("button-login")).toBeEnabled();
    }
    await page.unroute("**/api/auth/login");
    await page.getByTestId("button-login").click();
    await expect(page.getByTestId("button-logout")).toBeVisible();
  });
}

test("ordinary wrong-password rejections still use a readable message", async ({ page, app }) => {
  await page.goto(app.url);
  await submit(page, { username: "owner", password: "wrong-password" });
  await expect(page.getByText("Invalid credentials").first()).toBeVisible();
  await expect(page.getByText(/401:|\{"message"/)).toHaveCount(0);
  await expect(page.getByTestId("alert-login-limited")).toHaveCount(0);
  await expectStillSignedOut(page, app.url);
});
