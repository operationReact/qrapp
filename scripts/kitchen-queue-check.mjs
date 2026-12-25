import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// Opens the kitchen queue with sample orders. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", active: true };
const profile = { id: 901, name: "Sample Admin", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations: [location], defaultLocation: location };
const item = (lineId, name, quantity = 1, extra = {}) => ({ lineId, name, quantity, isVeg: true, subtotal: 99, ready: false, ...extra });
const order = (id, status, items, extra = {}) => ({ id, orderNumber: `SAMPLE-${id}`, dailyNumber: id, tokenNumber: id, status, items, total: 99, customerPaid: 99, paymentStatus: "PENDING", userName: "Sample Customer", phone: "9000000000", stageAgeMinutes: 6, delayed: false, ...extra });
const orders = [
  order(2, "READY", [item(1, "Lemon Soda")], { total: 25, customerPaid: 25, stageAgeMinutes: 99, delayed: true }),
  order(3, "ORDER_PLACED", [item(2, "Jeera Rice")], { stageAgeMinutes: 18, delayed: true }),
  order(4, "ORDER_PLACED", [item(3, "Veg Cheese Sandwich")], { total: 69, customerPaid: 69 }),
  order(5, "PREPARING", [item(4, "Chapathi Combo", 2, { ready: true }), item(5, "Paneer Butter Masala with a long name")], { paymentStatus: "PAID", total: 1297, customerPaid: 1297 }),
];
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [320, 360, 412, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 727 }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(({ profile, location }) => {
      localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" }));
      localStorage.setItem("active-location", JSON.stringify(location));
    }, { profile, location });
    const sent = [];
    await context.route("https://api.broandbro.in/**", async route => {
      const request = route.request(), p = new URL(request.url()).pathname;
      const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== "GET") { sent.push([p, request.postDataJSON()]); return route.fulfill({ json: {}, headers }); }
      const json = p === "/auth/me" ? profile : p.startsWith("/api/locations") ? [location] : /order/.test(p) && !/pre-order|summary|flag|stat/.test(p) ? orders : [];
      return route.fulfill({ json, headers });
    });
    const page = await context.newPage();
    await page.goto(origin + "/admin/kitchen-queue");
    await page.getByRole("button", { name: /^Start preparing/ }).first().waitFor();
    assert.deepEqual(await page.locator(".kq-stage > h2").allTextContents(), ["New2", "Cooking1", "Ready1"], "Orders are grouped in kitchen order");
    const cards = await page.locator(".kq-card").evaluateAll(list => list.map(card => ({ h: card.getBoundingClientRect().height, over: card.scrollWidth > card.clientWidth + 1, items: card.querySelectorAll(".kq-items li").length, small: [...card.querySelectorAll("button,a")].filter(b => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).length })));
    assert(cards.every(card => !card.over && card.small === 0 && card.h <= 60 + card.items * 70), "Compact cards with full-size buttons at " + width + ": " + JSON.stringify(cards));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "No sideways scrolling");
    await page.screenshot({ path: `${out}/${width}-queue.png`, animations: "disabled" });
    await page.getByRole("checkbox", { name: /Paneer/ }).click();
    await page.getByRole("button", { name: "Start preparing, order #3" }).click();
    await page.waitForFunction(() => true); await page.waitForTimeout(300);
    assert.equal(sent.length, 2, "One tick and one move were sent: " + JSON.stringify(sent));
    await page.getByRole("button", { name: /^Collect ₹25/ }).click();
    await page.getByRole("dialog").getByText("Did you receive ₹25?").waitFor();
    await page.screenshot({ path: `${out}/${width}-collect.png`, animations: "disabled" });
    await context.close();
    console.log("Kitchen queue passed: " + width);
  }
} finally { await browser.close(); }
