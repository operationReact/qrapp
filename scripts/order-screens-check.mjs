import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// Party orders for the admin, and the Pre-orders and Completed tabs of the kitchen queue, with sample orders. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", active: true };
const profile = { id: 901, name: "Sample Admin", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations: [location], defaultLocation: location };
const day = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + offset * 86400000));
const party = (id, status, extra = {}) => ({ id, status, userName: "Sample Customer", userPhone: "9000000000", eventType: "Birthday", numberOfPeople: 50, eventDateTime: `${day(id)}T19:00:00`, venue: "Block B, clubhouse", menuItems: ["Veg Biryani", "Paneer Tikka", "Gulab Jamun"], ...extra });
const parties = [
  party(1, "NEW", { quotedTotal: 12450, callbackRequested: true, specialNotes: "Less spicy for children" }), party(2, "UNDER_REVIEW", { eventType: "Engagement", budgetAmount: 20000 }), party(3, "PENDING_ESTIMATE", { eventType: "Office lunch", userName: "A customer with quite a long name" }),
  party(4, "ESTIMATE_SENT", { estimatedTotalAmount: 18000, estimatedTotalExpense: 13000, estimatedTotalProfit: 5000, estimateExpiresAt: new Date(Date.now() + 9e7).toISOString() }), party(5, "ADVANCE_PENDING", { estimatedTotalAmount: 9000, eventType: "Wedding", locationId: 2 }),
  party(6, "CONFIRMED", { estimatedTotalAmount: 40000, advancePaidAmount: 12000, estimatedTotalExpense: 29000, estimatedTotalProfit: 11000 }), party(7, "DELIVERED", { estimatedTotalAmount: 10000, advancePaidAmount: 3000, balanceAmount: 7000 }),
  party(8, "COMPLETED", { estimatedTotalAmount: 7000, advancePaidAmount: 2100, balancePaid: true, balancePaidAmount: 4900 }), party(9, "CANCELLED"), party(10, "REJECTED"), party(11, "ESTIMATE_EXPIRED"),
];
const item = (lineId, name, quantity = 1, extra = {}) => ({ lineId, itemId: lineId, name, quantity, isVeg: true, subtotal: 99, ready: false, ...extra });
const order = (id, status, items, extra = {}) => ({ id, locationId: 1, orderNumber: `MT-${day(0).replaceAll("-", "")}-${id}`, status, items, totalItems: items.length, total: 99, customerPaid: 99, paymentStatus: "PAID", userName: "Sample Customer", phone: "9000000000", preOrder: true, scheduledAt: `${day(0)}T1${id % 9}:30:00`, stageAgeMinutes: 6, ...extra });
const pre = [order(12, "ORDER_PLACED", [item(1, "Idli Sambar", 2), item(2, "Masala Dosa", 1)]), order(11, "ORDER_PLACED", [item(1, "Idli Sambar", 4)], { paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL", adminNote: "Extra chutney" }), order(13, "PREPARING", [item(3, "Chapathi Combo", 2, { ready: true }), item(4, "Paneer Butter Masala with a long name")]), order(14, "READY", [item(5, "Mini Meals")]), order(10, "COMPLETED", [item(6, "Upma")])];
const done = [order(2, "COMPLETED", [item(1, "Upma")], { preOrder: false, total: 25, customerPaid: 25, completedAt: `${day(0)}T18:37:00` }), order(7, "COMPLETED", [item(1, "Chapathi Combo"), item(2, "Lemon Soda", 2), item(3, "Muskmelon Milk Shake")], { completedAt: `${day(0)}T14:05:00`, customerPaid: 1288 }), order(1, "COMPLETED", [item(1, "Mini Meals"), item(2, "Lemon Soda")], { preOrder: false, customerPaid: 188, paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL", completedAt: `${day(-1)}T13:24:00` })];
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [320, 360, 412, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(({ profile, location }) => {
      localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" }));
      localStorage.setItem("active-location", JSON.stringify(location));
    }, { profile, location });
    const sent = [], asked = []; let preOrders = pre;
    await context.route("https://api.broandbro.in/**", async route => {
      const request = route.request(), url = new URL(request.url()), p = url.pathname, headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== "GET") { sent.push([p, request.postDataJSON()]); return route.fulfill({ json: {}, headers }); }
      asked.push(url);
      const json = p === "/auth/me" ? profile : p.startsWith("/api/locations") ? [location] : p === "/admin/party-orders" ? parties : p === "/admin/pre-orders/kitchen" ? (url.searchParams.get("date") === day(1) ? [] : preOrders)
        : p === "/admin/pre-orders/dashboard" ? { pendingPreOrders: 1, todayPreOrders: 4, tomorrowPreOrders: 0, overduePreOrders: 1 } : p === "/admin/pre-orders" ? { content: [order(21, "PRE_ORDERED", [item(1, "Idli Sambar", 2)], { scheduledAt: `${day(-1)}T09:00:00` }), ...pre, order(22, "CANCELLED", [item(1, "Upma")])], totalPages: 1 }
          : p === "/admin/orders" && url.searchParams.get("status") === "COMPLETED" ? { content: url.searchParams.get("paymentStatus") === "UNPAID" ? done.slice(2) : done, totalElements: url.searchParams.get("paymentStatus") === "UNPAID" ? 1 : 3, totalPages: 1 } : [];
      return route.fulfill({ json, headers });
    });
    const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message));
    const fine = async (root, name) => {
      const found = await root.evaluate(el => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, small: [...el.querySelectorAll("button,a,summary")].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 32) && !b.closest(".po-dishes"); }).map(b => `${b.textContent || b.ariaLabel} ${Math.round(b.getBoundingClientRect().height)}`), cut: [...el.querySelectorAll("article,.kc-row,.kc-sum,.pq-money")].filter(c => c.scrollWidth > c.clientWidth + 1).length }));
      assert.deepEqual(found, { wide: false, small: [], cut: 0 }, `${name} at ${width}`);
      await page.screenshot({ path: `${out}/${width}-${name}.png`, animations: "disabled" });
    };
    const colours = (list) => list.evaluateAll(all => new Set(all.map(el => getComputedStyle(el).backgroundColor)).size);

    await page.goto(origin + "/admin/party-orders"); const boss = page.getByTestId("admin-party-orders"), cards = boss.getByTestId("admin-party-order-card");
    await cards.nth(3).waitFor(); await boss.getByText("₹50,000").waitFor(); await boss.getByText("₹35,000").waitFor(); assert.equal(await cards.count(), 4, "A price that ran out is back in To price");
    await cards.locator(".cl-scene img").evaluateAll(list => Promise.all(list.map(img => img.decode()))); await fine(boss, "admin-party");
    await cards.first().getByRole("button", { name: "Confirm ₹12,450" }).click(); for (let i = 0; i < 40 && !sent.length; i++) await page.waitForTimeout(50); assert.deepEqual(sent.at(-1), ["/admin/party-orders/1/estimate", { estimatedAmount: 12450, currency: "INR" }]);
    await boss.getByRole("button", { name: /Booked/ }).click(); await cards.getByText("Money and notes").click(); await cards.getByText("₹1,904.76").waitFor(); await cards.getByText("₹9,095.24").waitFor(); await fine(boss, "admin-party-confirmed");
    await boss.getByText("1 more at other locations.").waitFor(); await boss.getByRole("button", { name: "Show all" }).click(); await boss.getByLabel("Search party orders").fill("wedding"); assert.equal(await cards.count(), 1);
    await boss.getByLabel("Search party orders").fill("sample"); assert.equal(await cards.count(), 10); assert.equal(await colours(cards.locator("header")), 3, "Colours follow the event, not the status");
    await boss.getByLabel("Search party orders").fill("nobody"); await boss.getByText("No booking matches").waitFor();

    await page.goto(origin + "/admin/kitchen-queue"); await page.getByRole("button", { name: "Pre-orders" }).click(); const kitchen = page.getByTestId("kitchen-pre-orders");
    await kitchen.getByText("To cook").waitFor(); assert.equal(await kitchen.locator(".kp-make li").first().innerText().then(text => text.replace(/\s+/g, " ")), "6× Idli Sambar");
    assert.equal(await colours(kitchen.locator(".kp-stages button")), 4, "Every stage has its own colour"); await fine(kitchen, "kitchen-pre-orders");
    await page.locator(".kq-list").evaluate(el => el.scrollTo(0, 420)); await page.screenshot({ path: `${out}/${width}-kitchen-pre-orders-2.png`, animations: "disabled" });
    await kitchen.getByRole("button", { name: /Ready/ }).first().click(); assert.equal(await kitchen.locator(".kp-card").count(), 1); await kitchen.getByRole("button", { name: /Booked/ }).click();
    const before = sent.length; await kitchen.getByRole("button", { name: "Start preparing" }).first().click(); for (let i = 0; i < 40 && sent.length === before; i++) await page.waitForTimeout(50); assert.deepEqual(sent.at(-1), ["/admin/orders/11/status", { status: "PREPARING" }]);
    await kitchen.getByRole("group", { name: "Pickup day" }).getByRole("button").nth(1).click(); await kitchen.getByText("No pre-orders tomorrow").waitFor(); await fine(kitchen, "kitchen-pre-orders-none");

    await page.getByRole("button", { name: "Completed", exact: true }).click(); const ledger = page.getByTestId("kitchen-completed"); await ledger.locator(".kc-row").nth(2).waitFor();
    await ledger.getByText("₹1,501").waitFor(); await fine(ledger, "kitchen-completed");
    await ledger.getByRole("button", { name: "7 days" }).click(); await ledger.getByRole("heading", { name: "Yesterday" }).waitFor(); assert.equal(asked.at(-1).searchParams.get("from"), day(-6));
    await ledger.getByRole("button", { name: "Unpaid", exact: true }).click(); await ledger.getByText("1 order completed").waitFor(); assert.equal(await ledger.locator(".kc-row").count(), 1);
    await ledger.locator(".kc-row").click(); await page.getByRole("dialog").waitFor();

    await page.goto(origin + "/admin/pre-orders"); await page.locator(".kp-card").first().waitFor(); assert.equal(await page.locator(".kp-card").count(), 7); assert.equal(await colours(page.locator(".kp-card > header")), 6, "Late, accepted, cooking, ready, done and cancelled differ"); await fine(page.locator(".bb-ap-page"), "admin-pre-orders");
    await page.locator(".kp-card").nth(1).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}/${width}-admin-pre-orders-2.png`, animations: "disabled" });
    assert.deepEqual(problems, []);
    console.log("Verified order screens at " + width + "px"); await context.close();
  }
} finally { await browser.close(); }
