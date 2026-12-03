// Captures real compiled UI with synthetic browser-only API responses.
// No application authentication is bypassed; no database or provider is contacted.
import { chromium } from "@playwright/test";
import { fork } from "node:child_process";
import fs from "node:fs/promises";
const out = "generated-artifacts/flow-production";
await fs.mkdir(`${out}/screens`, { recursive: true });
const child = fork("tests/browser/fixture-server.ts", {
  execArgv: ["--import", "tsx"],
  env: { PATH: process.env.PATH, NODE_ENV: "test", SERVICE_FIXTURE: "1" },
  stdio: ["ignore", "pipe", "pipe", "ipc"],
});
child.stderr.on("data", d => process.stderr.write(d));
const browser = await chromium.launch({ headless: true, executablePath: "/repl/tools/bin/chromium", args: ["--no-sandbox"] });
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Fixture timeout")), 20000);
    child.once("message", m => { clearTimeout(timer); resolve(m.port); });
    child.once("exit", () => reject(new Error("Fixture exited")));
  });
  const base = `http://127.0.0.1:${port}`;
  const svg = (title, subtitle, color = "#6d28d9") => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#100d1c"/><circle cx="1000" cy="120" r="320" fill="${color}" opacity=".24"/><rect x="85" y="95" width="85" height="85" rx="20" fill="${color}"/><text x="127" y="153" text-anchor="middle" font-family="sans-serif" font-size="40" fill="white">H</text><text x="85" y="350" font-family="sans-serif" font-size="64" fill="white">${title}</text><text x="85" y="425" font-family="sans-serif" font-size="28" fill="#ddd">${subtitle}</text><text x="85" y="730" font-family="sans-serif" font-size="22" fill="#aaa">FICTIONAL HOTEL • DEMONSTRATION ARTWORK</text></svg>`)}`;
  let mode = "guest", signed = false, landing = false;
  const logo = svg("Harbour Demo Hotel", "Comfort. Connected.");
  const guest = () => ({ id: 2, username: "demo-hotel", role: "hotel", hotelName: "Harbour Demo Hotel • Comfort. Connected.", logoUrl: logo,
    landingPageEnabled: landing, landingImage1: svg("Welcome to your stay", "Discover Harbour Demo Hotel"),
    landingImage2: svg("Dine and unwind", "Explore hotel dining • illustrative promotion", "#0f766e"),
    landingImage3: svg("Make yourself at home", "Entertainment and services within reach", "#be185d"),
    webrtcButtonImage: "/app-logo.png", webrtcUrl: "https://wa.me/10000000000",
    guestContact: { guestName: "Alex", roomNumber: "1213" }, guestContactSource: "stay", roomAccess: { hotelId: 2, roomNumber: "1213" } });
  const videos = ["A Coastal Journey", "Mountain Horizons", "A Family Adventure", "城市漫步", "Jelajah Alam", "குடும்ப பயணம்"].map((title, i) => ({
    id: i + 101, userId: 2, title, youtubeUrl: "https://www.youtube.com/watch?v=rieZ6VqW8Po",
    language: ["English","English","English","中文","Malay","Tamil"][i],
    category: ["Documentary","Documentary","Kids","Documentary","Documentary","Kids"][i],
    description: "Demonstration title only; not a supplied or licensed movie.",
    imageUrl: svg(title, "DEMO TITLE — not a content-rights claim"), isAvailable: true,
    lastCheckedAt: null,
  }));
  const context = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    let body = [];
    if (url.pathname === "/api/auth/me") {
      if (!signed) return route.fulfill({ status: 401, json: { message: "Demo signed out" } });
      body = mode === "guest" ? guest() : { ...guest(), role: "manager", id: 1, landingPageEnabled: false, roomAccess: null };
    } else if (url.pathname === "/api/auth/room-login") { signed = true; landing = true; body = guest(); }
    else if (url.pathname === "/api/ip-check") body = { allowed: true, ip: "" };
    else if (url.pathname.includes("/context/")) body = { hotelName: "Harbour Demo Hotel", roomNumber: "1213", available: true };
    else if (url.pathname.includes("/guest-contact")) body = { guestContact: guest().guestContact, guestContactSource: "stay" };
    else if (url.pathname.includes("service-buttons")) body = [
      { id: 1, label: "Housekeeping", buttonImage: "/app-logo.png", buttonUrl: "https://wa.me/10000000000" },
      { id: 2, label: "F&B Service", buttonImage: "/app-logo.png", buttonUrl: "https://wa.me/10000000000" },
    ];
    else if (url.pathname === "/api/hotel-users") body = [{ ...guest(), isActive: true, subAccounts: [], unavailableVideoCount: 0 }];
    else if (url.pathname.includes("videos") && !url.pathname.includes("retry-jobs")) body = videos;
    return route.fulfill({ json: body });
  });
  // Never allow provider playback. A blank blocked embed is disclosed in the guide.
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const manifest = [];
  async function shot(name, description) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/screens/${name}.png`, fullPage: true });
    manifest.push({ file: `screens/${name}.png`, description, kind: "Real app UI rendered with fictional browser-only demo data" });
  }
  await page.goto(base);
  await shot("01-general-login", "General guest and staff login, mobile");
  await page.goto(`${base}/stay/2/1213`);
  await page.getByTestId("input-stay-guest-name").waitFor();
  await shot("02-room-login", "Room-specific guest-name and stay-password login");
  await page.getByTestId("input-stay-guest-name").fill("Alex");
  await page.getByTestId("input-stay-password").fill("00000000");
  await shot("03-credentials-demo", "Fictional demo name and masked dummy password; never a valid pass");
  await page.getByTestId("button-stay-login").click();
  await page.getByTestId("landing-image-0").waitFor();
  await shot("04-landing-1", "Actual landing component; fictional welcome artwork");
  await page.getByTestId("landing-image-1").waitFor();
  await shot("05-landing-2", "Actual landing component; fictional dining artwork");
  await page.getByTestId("landing-image-2").waitFor();
  await shot("06-landing-3", "Actual landing component; fictional services artwork");
  await page.getByTestId("button-language-English").waitFor({ timeout: 20000 });
  landing = false;
  await shot("07-guest-home-mobile", "Hotel logo/slogan, language selection and service cards");
  await page.getByTestId("button-service-1").click();
  await shot("08-housekeeping-contact", "Verified fictional guest and room in actual WhatsApp confirmation UI");
  await page.getByTestId("button-confirm-whatsapp").click();
  await page.getByTestId("link-open-whatsapp").waitFor();
  await shot("09-whatsapp-handoff", "Prepared handoff link; no WhatsApp message sent");
  await page.keyboard.press("Escape");
  await page.getByTestId("button-language-English").click();
  await shot("10-category-selection", "English category cards");
  await page.getByTestId("button-category-Documentary").click();
  await shot("11-movie-library", "Movie library with original fictional title cards");
  await page.getByTestId("input-search-videos").fill("Coastal");
  await shot("12-movie-search", "Library search; fictional title");
  await page.getByTestId("card-video-101").click();
  await page.getByTestId("video-player-external-link").waitFor();
  await shot("13-player-tv-casting", "Actual player dialog and TV Casting link; external player deliberately blocked, not proof of playback");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base);
  await shot("14-guest-home-desktop", "Desktop branded guest portal with all languages and services");
  mode = "manager";
  await page.reload();
  await page.getByTestId("button-select-user-2").waitFor();
  await shot("15-manager-portal", "Manager hotel selection portal, fictional hotel");
  await page.getByTestId("button-select-user-2").click();
  await shot("16-manager-library", "Manager content library, fictional titles");
  await page.getByTestId("button-add-video").click();
  await shot("17-manager-add-video", "Manager add-video dialog");
  await fs.writeFile(`${out}/screen-manifest.json`, JSON.stringify({ capturedAt: new Date().toISOString(), errors, screens: manifest }, null, 2));
  console.log(JSON.stringify({ screenshots: manifest.length, errors }));
} finally {
  await browser.close();
  child.kill("SIGKILL");
}
