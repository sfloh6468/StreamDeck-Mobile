import { test as base, expect, type Page } from "@playwright/test";
import { fork } from "node:child_process";

const test = base.extend<{ appUrl: string }>({
  appUrl: async ({}, use) => {
    const child = fork("tests/browser/fixture-server.ts", {
      execArgv: ["--import", "tsx"], env: { PATH: process.env.PATH, NODE_ENV: "test", SERVICE_FIXTURE: "1" },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    try {
      const port = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Fixture startup timeout")), 15000);
        child.once("message", (m: any) => { clearTimeout(timer); resolve(m.port); });
        child.once("exit", () => { clearTimeout(timer); reject(new Error("Fixture exited")); });
      });
      await use(`http://127.0.0.1:${port}`);
    } finally {
      child.kill("SIGKILL");
      await new Promise<void>(r => child.exitCode !== null || child.signalCode !== null ? r() : child.once("exit", () => r()));
    }
  },
});

async function login(page: Page, url: string, username: string, password = "fixture-only") {
  await page.goto(url);
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("button-login").click();
  await expect(page.getByTestId("button-logout")).toBeVisible();
}

async function confirm(page: Page, phone: string, name = "林 & O'Neil", room = "001213A") {
  await page.getByTestId("button-confirm-whatsapp").click();
  const link = page.getByTestId("link-open-whatsapp");
  await expect(link).toBeVisible();
  const url = new URL((await link.getAttribute("href"))!);
  expect(url.hostname).toBe("wa.me");
  expect(url.pathname).toBe(`/${phone}`);
  expect(url.searchParams.get("text")).toBe(`I am ${name} from Room ${room}`);
  expect(url.href).not.toContain("fixture-only");
  expect(await link.getAttribute("rel")).toContain("noopener");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("guest handoff uses session-only contact, all recipients, PMS identity and explicit navigation", async ({ page, context, appUrl }) => {
  // Intercept all external navigation. These tests never contact WhatsApp.
  await context.route("https://wa.me/**", route => route.fulfill({ body: "Intercepted WhatsApp destination" }));
  await context.route("https://example.com/**", route => route.fulfill({ body: "Intercepted external service" }));
  await login(page, appUrl, "room");
  await page.getByTestId("button-webrtc-service").click();
  await expect(page.getByTestId("input-whatsapp-room-number")).toHaveValue("");
  await page.getByTestId("input-whatsapp-guest-name").fill("林 & O'Neil");
  await page.getByTestId("input-whatsapp-room-number").fill("001213A");
  expect(context.pages()).toHaveLength(1);
  await confirm(page, "60122326330");
  const opened = page.waitForEvent("popup");
  await page.getByTestId("link-open-whatsapp").click();
  const popup = await opened;
  await popup.waitForLoadState();
  expect(new URL(popup.url()).hostname).toBe("wa.me");
  await popup.close();
  await page.keyboard.press("Escape");
  await page.reload();
  for (const [id, phone] of [[1, "60122326331"], [2, "60122326332"]] as const) {
    await page.getByTestId(`button-service-${id}`).click();
    await expect(page.getByTestId("input-whatsapp-room-number")).toHaveValue("001213A");
    await confirm(page, phone);
    await page.keyboard.press("Escape");
  }
  const external = page.waitForEvent("popup");
  await page.getByTestId("button-service-3").click();
  const externalPage = await external;
  await externalPage.waitForLoadState();
  expect(externalPage.url()).toBe("https://example.com/service");
  await externalPage.close();
  await page.getByTestId("button-logout").click();
  await login(page, appUrl, "owner");
  await page.getByTestId("button-webrtc-service").click();
  await expect(page.getByTestId("input-whatsapp-guest-name")).toHaveValue("");
  await expect(page.getByTestId("input-whatsapp-room-number")).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.getByTestId("button-logout").click();
  await login(page, appUrl, "001A", "Loh");
  await page.getByTestId("button-webrtc-service").click();
  await expect(page.getByTestId("input-whatsapp-guest-name")).toHaveValue("Loh");
  await expect(page.getByTestId("input-whatsapp-room-number")).toHaveAttribute("readonly", "");
  await confirm(page, "60122326330", "Loh", "001A");
});

test("verified WhatsApp details are checked again before preparing a message", async ({ page, context, appUrl }) => {
  await login(page, appUrl, "001A", "Loh");
  await page.getByTestId("button-webrtc-service").click();
  await expect(page.getByTestId("input-whatsapp-guest-name")).toHaveValue("Loh");
  for (const status of [401, 503, 200]) {
    await page.route("**/api/auth/guest-contact", route => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(status === 200
        ? { guestContactSource: "pms", guestContact: { guestName: "New occupant", roomNumber: "001A" } }
        : { message: "Unavailable" }),
    }));
    await page.getByTestId("button-confirm-whatsapp").click();
    await expect(page.getByTestId("whatsapp-confirm-error")).toBeVisible();
    await expect(page.getByTestId("link-open-whatsapp")).toHaveCount(0);
    await expect(page.getByTestId("input-whatsapp-guest-name")).toHaveValue("Loh");
    expect(context.pages()).toHaveLength(1);
    await page.unroute("**/api/auth/guest-contact");
  }
  await confirm(page, "60122326330", "Loh", "001A");
});

test("sign-in retry guidance preserves the form and allows recovery", async ({ page, appUrl }) => {
  await page.clock.install();
  await page.goto(appUrl);
  await page.getByTestId("input-username").fill("room");
  await page.getByTestId("input-password").fill("fixture-only");
  for (const status of [429, 503]) {
    const message = status === 429 ? "Too many sign-in attempts. Please try again in 30 seconds."
      : "Sign-in is temporarily unavailable. Please try again in 30 seconds.";
    await page.route("**/api/auth/login", route => route.fulfill({
      status, headers: { "Retry-After": "30" }, json: { message, retryAfter: 30 },
    }));
    await page.getByTestId("button-login").click();
    // Inline countdown (see login-limits.spec.ts for the full limiter matrix).
    await expect(page.getByTestId("alert-login-limited")).toContainText(message.split(".")[0]);
    await expect(page.getByTestId("text-login-retry")).toHaveText(/Please wait (29|30) seconds/);
    await expect(page.getByTestId("button-logout")).toHaveCount(0);
    await expect(page.getByTestId("input-username")).toHaveValue("room");
    await expect(page.getByTestId("button-login")).toBeDisabled();
    await page.clock.fastForward(30_000);
    await expect(page.getByTestId("button-login")).toBeEnabled();
    await page.unroute("**/api/auth/login");
  }
  await page.getByTestId("button-login").click();
  await expect(page.getByTestId("button-logout")).toBeVisible();
});

test("supervisor sign-out action requires confirmation and handles failure", async ({ page, appUrl }) => {
  await login(page, appUrl, "supervisor");
  await page.getByTestId("button-change-password-2").click();
  let calls = 0;
  await page.route("**/api/users/2/sign-out", route => {
    calls++;
    return route.fulfill({ status: calls === 1 ? 503 : 200,
      json: calls === 1 ? { message: "Please retry" } : { signedOut: false } });
  });
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByTestId("button-sign-out-account").click();
  expect(calls).toBe(0);
  page.once("dialog", dialog => dialog.accept());
  await page.getByTestId("button-sign-out-account").click();
  await expect(page.getByText("Sign-out failed", { exact: true })).toBeVisible();
  await expect(page.getByTestId("button-sign-out-account")).toBeEnabled();
  page.once("dialog", dialog => dialog.accept());
  await page.getByTestId("button-sign-out-account").click();
  await expect(page.getByText("Account signed out", { exact: true })).toBeVisible();
  expect(calls).toBe(2);
});

test("supervisor configures customer care and creates/edits department WhatsApp links", async ({ page, appUrl }) => {
  await login(page, appUrl, "supervisor");
  await page.getByTestId("button-webrtc-2").click();
  await page.getByTestId("input-webrtc-url-type").selectOption("whatsapp");
  await page.getByTestId("input-webrtc-url").fill("https://wa.me/+60122326330?text=discard");
  await page.getByTestId("button-save-webrtc").click();
  await expect(page.getByTestId("text-webrtc-title")).toHaveCount(0);
  await page.getByTestId("button-webrtc-2").click();
  await expect(page.getByTestId("input-webrtc-url")).toHaveValue("https://wa.me/60122326330");
  await page.getByTestId("button-close-webrtc").click();
  await page.getByTestId("button-service-btns-2").click();
  await page.getByTestId("input-new-btn-label").fill("New Housekeeping");
  await page.getByTestId("input-new-btn-url-type").selectOption("whatsapp");
  await page.getByTestId("input-new-btn-url").fill("123");
  await page.getByTestId("button-add-service-btn").click();
  await expect(page.getByTestId("service-btn-4")).toHaveCount(0);
  await page.getByTestId("input-new-btn-url").fill("+60 (12) 232-6331");
  await page.getByTestId("button-add-service-btn").click();
  await expect(page.getByTestId("service-btn-4")).toContainText("https://wa.me/60122326331");
  await page.getByTestId("button-edit-svc-4").click();
  await expect(page.getByTestId("input-edit-btn-url-type")).toHaveValue("whatsapp");
  await page.getByTestId("input-edit-btn-url").fill("https://wa.me/+60122326332?text=discard");
  await page.getByTestId("button-save-edit-btn").click();
  await expect(page.getByTestId("service-btn-4")).toContainText("https://wa.me/60122326332");
  await page.getByTestId("button-close-service-btns").click();
  await page.reload();
  await page.getByTestId("button-service-btns-2").click();
  await expect(page.getByTestId("service-btn-4")).toContainText("https://wa.me/60122326332");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
