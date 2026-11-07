// This guard runs before any application module can open a connection.
import "../integration/isolated-database";
import { test as base, expect, type Page } from "@playwright/test";
import { fork, type ChildProcess } from "node:child_process";
import { createServer, request } from "node:http";
import { randomUUID } from "node:crypto";
import { storage } from "../../server/storage";
import { pool } from "../../server/db";

type App = {
  url: string;
  restart: () => Promise<void>;
  switchInstance: () => void;
  first: { id: number; username: string };
  second: { id: number; username: string };
};

const test = base.extend<{ app: App }>({
  app: async ({}, use) => {
    const children = new Set<ChildProcess>();
    async function stop(child: ChildProcess) {
      if (child.exitCode === null && child.signalCode === null) {
        await new Promise<void>(resolve => {
          child.once("exit", () => resolve());
          child.kill("SIGKILL");
        });
      }
      children.delete(child);
    }
    async function start() {
      const child = fork("tests/browser-sessions/server.ts", [], {
        execArgv: ["--import", "tsx"],
        env: { PATH: process.env.PATH, NODE_ENV: "test",
          STORAGE_TEST_SOCKET: process.env.STORAGE_TEST_SOCKET,
          DATABASE_URL: process.env.DATABASE_URL,
          SESSION_SECRET: "disposable-browser-session-secret" },
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      });
      children.add(child);
      const port = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Session server startup timeout")), 15000);
        child.once("message", (message: { port: number }) => { clearTimeout(timer); resolve(message.port); });
        child.once("error", error => { clearTimeout(timer); reject(error); });
        child.once("exit", code => { clearTimeout(timer); reject(new Error(`Session server exited: ${code}`)); });
      });
      return { child, port };
    }
    // One browser origin, like a load balancer; cookies/storage are never copied
    // or replaced when requests move between independent application processes.
    let target = 0;
    const proxy = createServer((req, res) => {
      const upstream = request({ hostname: "127.0.0.1", port: target,
        path: req.url, method: req.method, headers: req.headers }, response => {
        res.writeHead(response.statusCode!, response.headers);
        response.pipe(res);
      });
      upstream.on("error", () => { res.writeHead(502); res.end("Instance unavailable"); });
      req.pipe(upstream);
    });
    try {
      const suffix = randomUUID();
      const first = await storage.createUser({ username: `first-${suffix}`, password: "test-only", role: "hotel" });
      const second = await storage.createUser({ username: `second-${suffix}`, password: "test-only", role: "hotel" });
      for (const [user, title] of [[first, "First hotel private film"], [second, "Second hotel private film"]] as const) {
        await storage.updateUserWebrtc(user.id, { webrtcUrl: "https://wa.me/60122326330",
          webrtcButtonImage: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" });
        await storage.createVideo({ userId: user.id, title, youtubeUrl: "https://www.youtube.com/watch?v=abcdefghijk" });
      }
      let a = await start();
      const b = await start();
      target = a.port;
      await new Promise<void>(resolve => proxy.listen(0, "127.0.0.1", resolve));
      await use({
        url: `http://127.0.0.1:${(proxy.address() as { port: number }).port}`,
        first, second,
        restart: async () => { await stop(a.child); a = await start(); target = a.port; },
        switchInstance: () => { target = b.port; },
      });
    } finally {
      proxy.closeAllConnections();
      await new Promise<void>(resolve => proxy.close(() => resolve()));
      await Promise.all([...children].map(stop));
    }
  },
});
test.afterAll(async () => { await pool.end(); });

test("self password reset returns to login and clears access across instances", async ({ page, app }) => {
  const supervisor = await storage.createUser({
    username: `reset-supervisor-${randomUUID()}`, password: "test-only", role: "supervisor",
  });
  await page.goto(app.url);
  await login(page, supervisor.username);
  await page.getByTestId(`button-change-password-${supervisor.id}`).click();
  await page.getByTestId("input-change-password").fill("changed-password");
  await page.getByTestId("button-submit-password").click();
  await expect(page.getByTestId("input-username")).toBeVisible();
  app.switchInstance();
  expect(await (await page.request.get(`${app.url}/api/auth/me`)).json()).toBeNull();
  await page.getByTestId("input-username").fill(supervisor.username);
  await page.getByTestId("input-password").fill("changed-password");
  await page.getByTestId("button-login").click();
  await expect(page.getByTestId(`button-change-password-${supervisor.id}`)).toBeVisible();
});

async function login(page: Page, username: string) {
  await page.getByTestId("input-username").fill(username);
  await page.getByTestId("input-password").fill("test-only");
  await page.getByTestId("button-login").click();
  await expect(page.getByTestId("button-logout")).toBeVisible();
}
async function contact(page: Page, name: string, room: string) {
  await page.getByTestId("button-webrtc-service").click();
  await expect(page.getByTestId("input-whatsapp-guest-name")).toHaveValue(name);
  await expect(page.getByTestId("input-whatsapp-room-number")).toHaveValue(room);
}
async function library(page: Page, title: string, absent?: string) {
  await page.getByTestId("button-language-English").click();
  await page.getByTestId("button-category-Action").click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  if (absent) await expect(page.getByText(absent, { exact: true })).toHaveCount(0);
  await page.getByTestId("button-back-categories").click();
  await page.getByTestId("button-back-languages").click();
}

test("refresh survives a process crash and the same cookie works on another instance", async ({ page, context, app }) => {
  await page.goto(app.url);
  await login(page, app.first.username);
  await contact(page, "", "");
  await page.getByTestId("input-whatsapp-guest-name").fill("Restart Guest");
  await page.getByTestId("input-whatsapp-room-number").fill("101");
  await page.getByTestId("button-confirm-whatsapp").click();
  await expect(page.getByTestId("link-open-whatsapp")).toBeVisible();
  await page.keyboard.press("Escape");
  const cookie = (await context.cookies()).find(c => c.name === "connect.sid")!;
  expect(cookie).toBeTruthy();
  await app.restart();
  await page.reload();
  await library(page, "First hotel private film");
  await contact(page, "Restart Guest", "101");
  await page.keyboard.press("Escape");
  app.switchInstance();
  await page.reload();
  await expect(page.getByTestId("button-logout")).toBeVisible();
  await contact(page, "Restart Guest", "101");
  expect((await context.cookies()).find(c => c.name === "connect.sid")?.value).toBe(cookie.value);
  await page.keyboard.press("Escape");
  await page.getByTestId("button-logout").click();
  await expect(page.getByTestId("input-username")).toBeVisible();
  // No navigation: this must clear the live React Query cache, not reset it.
  await login(page, app.second.username);
  await library(page, "Second hotel private film", "First hotel private film");
  await expect(page.getByText("First hotel private film", { exact: true })).toHaveCount(0);
  await contact(page, "", "");
});

test("expired real sessions clear mounted guest data and allow immediate sign-in", async ({ page, app }) => {
  await page.goto(app.url);
  await login(page, app.first.username);
  await library(page, "First hotel private film");
  await contact(page, "", "");
  await page.getByTestId("input-whatsapp-guest-name").fill("Expired Guest");
  await page.getByTestId("input-whatsapp-room-number").fill("202");
  await page.getByTestId("button-confirm-whatsapp").click();
  await expect(page.getByTestId("link-open-whatsapp")).toBeVisible();
  await page.keyboard.press("Escape");
  await pool.query("UPDATE app_sessions SET expire = now() - interval '1 second' WHERE user_id = $1", [app.first.id]);
  app.switchInstance();
  // Exercise the actual 30-second auth poll without reloading or mocking auth.
  await expect(page.getByTestId("input-username")).toBeVisible({ timeout: 40000 });
  await expect(page.getByText("First hotel private film", { exact: true })).toHaveCount(0);
  await login(page, app.second.username);
  await library(page, "Second hotel private film", "First hotel private film");
  await expect(page.getByText("First hotel private film", { exact: true })).toHaveCount(0);
  await contact(page, "", "");
});
