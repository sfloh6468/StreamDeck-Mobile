import { test as base, expect, type Page } from "@playwright/test";
import { fork } from "node:child_process";

const test = base.extend<{ appUrl: string }>({
  appUrl: async ({}, use) => {
    const child = fork("tests/browser/fixture-server.ts", {
      execArgv: ["--import", "tsx"],
      env: { PATH: process.env.PATH, NODE_ENV: "test", SERVICE_FIXTURE: "1", ROOM_FIXTURE: "1" },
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
async function staffLogin(page: Page, appUrl: string, name = "manager") {
  await page.goto(appUrl);
  await page.getByTestId("input-username").fill(name);
  await page.getByTestId("input-password").fill("fixture-only");
  await page.getByTestId("button-login").click();
  await page.getByTestId("button-room-access").click();
  await page.getByTestId("select-room-access-hotel").selectOption("2");
}

test("QR destination check is staff-only and shows health warnings and retry", async ({ page, appUrl }) => {
  expect((await page.request.get(`${appUrl}/api/room-access/destination-health`)).status()).toBe(403);
  expect(await (await page.request.get(`${appUrl}/api/qr-destination-identity`)).json()).toEqual({ app: "streamdeck-room-access-v1" });
  await staffLogin(page, appUrl);
  expect((await page.request.get(`${appUrl}/api/room-access/destination-health?url=https://other.example.com`)).status()).toBe(400);
  await page.getByText("Print multi-room QR sheets", { exact: true }).click();
  const notice = page.getByLabel("QR destination health");
  await expect(notice).toContainText("has not been checked");
  let status = "timeout";
  await page.route("**/api/room-access/destination-health", async route => {
    await route.fulfill({ json: {
      origin: status === "mismatch" ? "https://other.example.com" : "https://streamdeck.tv",
      status: status === "mismatch" ? "healthy" : status,
      message: status === "timeout" ? "Destination check timed out." : "Destination is reachable over HTTPS.",
      checkedAt: new Date().toISOString(),
    } });
  });
  await notice.getByRole("button").click();
  await expect(notice).toContainText("Warning: Destination check timed out.");
  status = "healthy";
  await notice.getByRole("button").click();
  await expect(notice).toContainText("Destination is reachable over HTTPS.");
  status = "mismatch";
  await notice.getByRole("button").click();
  await expect(notice).toContainText("server checked a different origin");
  await page.unroute("**/api/room-access/destination-health");
  await page.route("**/api/room-access/destination-health", route => route.fulfill({ status: 403 }));
  await notice.getByRole("button").click();
  await expect(notice.getByRole("alert")).toContainText("Staff access required");
});

test("large hotel browsing preserves selections across pages and search with a 500-room cap", async ({ page, appUrl }) => {
  test.setTimeout(120_000);
  await staffLogin(page, appUrl);
  for (let start = 0; start < 1000; start += 500) {
    const response = await page.request.post(`${appUrl}/api/room-access/hotels/2/rooms/import`, {
      data: { text: Array.from({ length: 500 }, (_, i) => `L${String(start + i).padStart(4, "0")}`).join("\n"), save: true },
    });
    expect(response.ok()).toBe(true);
  }
  await page.getByRole("button", { name: "Refresh rooms", exact: true }).click();
  const list = page.getByLabel("Room access list", { exact: true });
  const pages = page.getByRole("navigation", { name: "Room list pages" });
  await expect(list.locator("article")).toHaveCount(25);
  await expect(pages).toContainText("1000 rooms · Page 1 of 40");
  await pages.getByRole("button", { name: "Next", exact: true }).click();
  await expect(list).toContainText("Room L0025");
  await page.getByLabel("Find a room or guest").fill("L0999");
  await expect(list.locator("article")).toHaveCount(1);
  await expect(list).toContainText("Room L0999");
  await page.getByLabel("Find a room or guest").fill("not-a-room");
  await expect(page.getByText("No matching rooms", { exact: true })).toBeVisible();
  await page.getByLabel("Find a room or guest").fill("");
  await expect(pages).toContainText("Page 1 of 40");
  await page.getByText("Print multi-room QR sheets", { exact: true }).click();
  const choices = page.getByLabel("Rooms to print", { exact: true });
  const printPages = page.getByRole("navigation", { name: "Print selection pages" });
  await expect(choices.getByRole("checkbox")).toHaveCount(25);
  await expect(page.getByRole("button", { name: "Select all rooms", exact: true })).toBeDisabled();
  await choices.getByRole("checkbox", { name: "Room L0000", exact: true }).check();
  await printPages.getByRole("button", { name: "Next", exact: true }).click();
  await choices.getByRole("checkbox", { name: "Room L0025", exact: true }).check();
  await page.getByLabel("Find rooms to print").fill("L0999");
  await choices.getByRole("checkbox", { name: "Room L0999", exact: true }).check();
  await page.getByRole("button", { name: "Preview 3 room QRs", exact: true }).click();
  await expect(page.getByLabel("QR sheet preview").locator("img")).toHaveCount(3);
  await expect(page.getByLabel("QR sheet preview")).toContainText("Room L0000");
  await expect(page.getByLabel("QR sheet preview")).toContainText("Room L0025");
  await expect(page.getByLabel("QR sheet preview")).toContainText("Room L0999");
  await page.getByLabel("Find rooms to print").fill("");
  await expect(choices.getByRole("checkbox", { name: "Room L0000", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Clear selection", exact: true }).click();
  for (let i = 0; i < 20; i++) {
    await page.getByRole("button", { name: "Select this page", exact: true }).click();
    await printPages.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Preview 500 room QRs", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Select this page", exact: true })).toBeDisabled();
  await expect(choices.getByRole("checkbox").first()).toBeDisabled();
  await page.getByRole("button", { name: "Refresh rooms", exact: true }).click();
  await expect(page.getByRole("button", { name: "Preview 500 room QRs", exact: true })).toBeEnabled();
  // Deleting a selected room prunes it without dropping other pages' choices.
  page.on("dialog", dialog => dialog.accept());
  await list.getByRole("button", { name: "Delete Room L0000", exact: true }).click();
  await expect(page.getByRole("button", { name: "Preview 499 room QRs", exact: true })).toBeEnabled();
  await page.getByTestId("select-room-access-hotel").selectOption("3");
  await page.getByText("Print multi-room QR sheets", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Preview 0 room QRs", exact: true })).toBeDisabled();
  await page.getByTestId("select-room-access-hotel").selectOption("2");
  await page.getByText("Print multi-room QR sheets", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Preview 0 room QRs", exact: true })).toBeDisabled();
});

test("batch import review, failed response recovery and multi-page local QR printing", async ({ page, appUrl }, info) => {
  await staffLogin(page, appUrl);
  await page.getByText("Import rooms in batches", { exact: true }).click();
  await page.getByLabel("Room file", { exact: true }).setInputFiles({
    name: "rooms.csv", mimeType: "text/csv", buffer: Buffer.from('roomNumber\n"001"\n12A\n001\nbad,row\n\n003\n004\n005\n006\n007'),
  });
  await page.getByRole("button", { name: "Preview import", exact: true }).click();
  await expect(page.getByLabel("Import preview")).toContainText("Repeated in this import");
  await expect(page.getByLabel("Import preview")).toContainText("(empty)");
  await expect(page.getByTestId("room-access-1")).toHaveCount(0);
  // Simulate a lost response after the server committed. Preview must reconcile.
  await page.route("**/rooms/import", async route => {
    if (route.request().postDataJSON().save) {
      await route.fetch();
      await route.abort();
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Confirm import of ready rooms" }).click();
  await expect(page.getByRole("alert")).toContainText("Preview again");
  await page.unroute("**/rooms/import");
  await page.getByRole("button", { name: "Preview import", exact: true }).click();
  await expect(page.getByLabel("Import preview")).toContainText("Already in this hotel");
  await expect(page.getByRole("button", { name: "Confirm import of ready rooms" })).toBeDisabled();
  await expect(page.getByTestId("room-access-1")).toContainText("001");
  await page.getByText("Print multi-room QR sheets", { exact: true }).click();
  await page.getByRole("button", { name: "Select all rooms", exact: true }).click();
  await page.getByRole("button", { name: "Preview 7 room QRs" }).click();
  await expect(page.getByLabel("QR sheet preview").locator("img")).toHaveCount(7);
  await expect(page.getByLabel("QR sheet preview")).toContainText("https://streamdeck.tv/stay/2/001");
  await page.screenshot({ path: info.outputPath("batch-qr-preview.jpg") });
  // Stub only the browser print dialog, leaving the actual print document intact.
  await page.evaluate(() => {
    const original = document.createElement.bind(document);
    document.createElement = ((...args: any[]) => {
      const node = (original as any)(...args);
      if (args[0] === "iframe") {
        const append = document.body.appendChild.bind(document.body);
        document.body.appendChild = ((child: any) => {
          const result = append(child);
          if (child === node) {
            child.contentWindow.print = () => {};
            document.body.appendChild = append;
          }
          return result;
        }) as any;
      }
      return node;
    }) as any;
  });
  for (const paper of ["A4", "Letter"]) {
    await page.getByLabel("Paper size").selectOption(paper);
    await page.getByRole("button", { name: "Print QR sheets", exact: true }).click();
    const frame = page.frameLocator('iframe[title="Room QR sheets"]');
    await expect(frame.locator(".card")).toHaveCount(7);
    await expect(frame.locator(".sheet")).toHaveCount(2);
    expect(await frame.locator("style").textContent()).toContain(`size:${paper}`);
    expect(await frame.locator(".card").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight))).toBe(true);
    await expect(frame.locator("body")).not.toContainText("fixture-only");
    await expect(frame.locator("body")).toContainText("https://streamdeck.tv/stay/2/001");
  }
  await page.getByTestId("select-room-access-hotel").selectOption("3");
  await expect(page.getByLabel("QR sheet preview")).toHaveCount(0);
  await expect(page.getByTestId("room-access-1")).toHaveCount(0);
});

test("front desk issues a room pass; guest QR login supplies WhatsApp identity and checkout revokes it", async ({ page, browser, appUrl }, info) => {
  test.setTimeout(90_000);
  page.on("dialog", dialog => dialog.accept());
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  await staffLogin(page, appUrl);
  await page.getByTestId("input-new-room-number").fill("001A");
  await page.getByTestId("button-add-room").click();
  const room = page.getByTestId("room-access-1");
  await expect(room).toContainText("Room 001A");
  await page.getByTestId("button-room-qr-1").click();
  const qr = page.getByTestId("image-room-qr");
  await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download QR" }).click();
  expect((await download).suggestedFilename()).toContain("001A");
  await page.keyboard.press("Escape");
  await page.getByTestId("button-issue-room-1").click();
  await page.getByLabel("Guest name", { exact: true }).fill("Loh & 王");
  await page.getByLabel("Pass duration").selectOption("3");
  await page.getByRole("button", { name: "Issue guest pass", exact: true }).click();
  const password = (await page.getByTestId("text-issued-room-password").textContent())!;
  expect(password).toMatch(/^\d{8}$/);
  const share = page.getByRole("link", { name: "Share via WhatsApp" });
  const shareUrl = new URL((await share.getAttribute("href"))!);
  expect(shareUrl.searchParams.get("text")).toContain(`/stay/2/001A`);
  await page.getByRole("button", { name: "Done — clear password" }).click();
  await expect(page.getByTestId("text-issued-room-password")).toHaveCount(0);
  await expect(room).toContainText("active");
  await page.screenshot({ path: info.outputPath("staff-room-access.jpg") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const guestContext = await browser.newContext({ viewport: page.viewportSize()! });
  const guest = await guestContext.newPage();
  try {
    guest.on("pageerror", err => errors.push(err.message));
    await guest.goto(`${appUrl}/stay/2/001A`);
    await expect(guest.getByRole("heading", { name: "Room 001A", exact: true })).toBeVisible();
    await guest.screenshot({ path: info.outputPath("room-login.jpg") });
    await guest.getByTestId("input-stay-guest-name").fill("Loh & 王");
    await guest.getByTestId("input-stay-password").fill("00000000");
    await guest.getByTestId("button-stay-login").click();
    await expect(guest.getByRole("alert")).toContainText("not valid");
    await guest.getByTestId("input-stay-password").fill(password);
    await guest.getByTestId("button-stay-login").click();
    await expect(guest.getByTestId("button-logout")).toBeVisible();
    await guest.reload();
    await guest.getByTestId("button-webrtc-service").click();
    await expect(guest.getByTestId("input-whatsapp-guest-name")).toHaveValue("Loh & 王");
    await expect(guest.getByTestId("input-whatsapp-room-number")).toHaveValue("001A");
    await expect(guest.getByTestId("input-whatsapp-guest-name")).toHaveAttribute("readonly", "");
    await guest.getByTestId("button-confirm-whatsapp").click();
    const url = new URL((await guest.getByTestId("link-open-whatsapp").getAttribute("href"))!);
    expect(url.searchParams.get("text")).toBe("I am Loh & 王 from Room 001A");
    expect(url.href).not.toContain(password);
    await guest.keyboard.press("Escape");
    await guest.getByTestId("button-logout").click();
    await expect(guest.getByTestId("button-stay-login")).toBeVisible();
    await guest.getByTestId("input-stay-guest-name").fill("Loh & 王");
    await guest.getByTestId("input-stay-password").fill(password);
    await guest.getByTestId("button-stay-login").click();
    await expect(guest.getByTestId("button-logout")).toBeVisible();
    await room.getByRole("button", { name: "Check out", exact: true }).click();
    await expect(room).toContainText("vacant");
    // No reload: auth polling must evict protected UI and stale guest identity.
    await expect(guest.getByTestId("button-stay-login")).toBeVisible({ timeout: 35000 });
    await guest.getByTestId("input-stay-guest-name").fill("Loh & 王");
    await guest.getByTestId("input-stay-password").fill(password);
    await guest.getByTestId("button-stay-login").click();
    await expect(guest.getByRole("alert")).toContainText("not valid");
    expect(await guest.evaluate(() => Object.keys(localStorage))).toHaveLength(0);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await guestContext.close(); }
  expect(errors).toEqual([]);
});

test("supervisor can replace and delete rooms; errors and hotel switching remain usable", async ({ page, appUrl }) => {
  page.on("dialog", dialog => dialog.accept());
  await staffLogin(page, appUrl, "supervisor");
  await page.getByTestId("input-new-room-number").fill("1213");
  await page.getByTestId("button-add-room").click();
  await page.getByTestId("button-issue-room-1").click();
  await page.getByLabel("Guest name", { exact: true }).fill("First Guest");
  await page.getByRole("button", { name: "Issue guest pass", exact: true }).click();
  const password1 = await page.getByTestId("text-issued-room-password").textContent();
  await page.getByRole("button", { name: "Done — clear password" }).click();
  await page.getByTestId("button-issue-room-1").click();
  await page.getByLabel("Guest name", { exact: true }).fill("Second Guest");
  await page.getByRole("button", { name: "Replace and issue pass", exact: true }).click();
  await expect(page.getByTestId("text-issued-room-password")).toBeVisible();
  const password2 = await page.getByTestId("text-issued-room-password").textContent();
  expect(password2).not.toBe(password1);
  await page.getByRole("button", { name: "Done — clear password" }).click();
  await page.getByTestId("select-room-access-hotel").selectOption("3");
  await expect(page.getByTestId("room-access-1")).toHaveCount(0);
  await page.getByTestId("select-room-access-hotel").selectOption("2");
  await expect(page.getByTestId("room-access-1")).toContainText("Second Guest");
  await page.getByRole("button", { name: "Delete Room 1213", exact: true }).click();
  await expect(page.getByTestId("room-access-1")).toHaveCount(0);
  await page.goto(`${appUrl}/stay/2/1213`);
  await expect(page.getByText("This room is unavailable.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("button-stay-login")).toHaveCount(0);
});
