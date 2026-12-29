// Offers, milestones and the orders behind them, for the people who run them. No real API is called; every name is made up.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "promotions"; await mkdir(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
const places = [{ id: 1, name: "Sample Food Court - Meenakshi", active: true }, { id: 2, name: "Sample Heights", active: true }];
const rule = (ruleType, params) => ({ ruleType, params: JSON.stringify(params) });
const day = (n, time = "13:05:00") => `${new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })}T${time}`;
const promo = (id, more) => ({ id, code: null, title: "Offer", description: null, promoType: "COUPON_CODE", stackMode: "NONE", isActive: true, isFirstOrderOnly: false, startsAt: null, expiresAt: null, totalUsageLimit: null, perUserLimit: null, totalUsed: 0, rewardType: "PERCENTAGE_DISCOUNT", rewardValue: 10, rewardMaxCap: 50, scopes: [], rules: [], ...more });
const personal = (id, userId, code, more) => promo(id, { code, title: "₹500.00 Milestone Reward 🎉", rewardValue: 5, totalUsageLimit: 1, perUserLimit: 1, expiresAt: day(26), rules: [rule("CUSTOMER", { userId, minSpend: 500 }), rule("TOTAL_USAGE_LIMIT", {})], ...more });
const fresh = () => ({
  promotions: [
    promo(1, { code: "WELCOME30", title: "₹30 off your first order", rewardType: "FLAT_DISCOUNT", rewardValue: 30, rewardMaxCap: null, isFirstOrderOnly: true, perUserLimit: 1, totalUsed: 12, totalUsageLimit: 100, rules: [rule("MIN_ORDER_AMOUNT", { minAmount: 150 })] }),
    promo(2, { promoType: "AUTOMATIC_DISCOUNT", title: "Afternoon offer", rules: [rule("TIME_WINDOW", { days: [1, 2, 3, 4, 5], from: "15:00", to: "18:00" })] }),
    promo(3, { code: "COMEBACK15", title: "We miss you", rewardValue: 15, startsAt: day(4), rules: [rule("INACTIVE_DAYS", { days: 30 })] }),
    promo(4, { code: "DIWALI50", title: "Diwali", rewardType: "FLAT_DISCOUNT", rewardValue: 50, expiresAt: day(-20), totalUsed: 40 }),
    promo(5, { code: "FIRST100", title: "First hundred orders", totalUsageLimit: 100, totalUsed: 100 }),
    promo(6, { code: "REGULAR10", title: "Regulars", isActive: false, rules: [rule("PAST_ORDERS", { orders: 5 })] }),
    personal(7, 21, "ASHA500", { totalUsed: 1 }), personal(8, 22, "RAVI500"), personal(9, 23, "MEENA500"),
  ],
  levels: [[500, 5, 50, 30], [1000, 8, 100, 30], [2500, 10, 150, 45], [5000, 12, 200, 45], [10000, 15, 300, 60]].map(([thresholdAmount, discountPct, maxCap, validityDays], i) => ({ id: i + 1, thresholdAmount, discountPct, maxCap, validityDays, isActive: i < 4 })),
});
const results = { days: 30, orders: { count: 310, sales: 38440, withOffer: 41, offerSales: 6820.5, given: 540 }, customers: { total: 96, firstOrders: 14, regulars: 18, away: 23 },
  hours: [[9, 18], [10, 22], [11, 30], [12, 64], [13, 71], [14, 33], [15, 12], [16, 9], [17, 16], [18, 21], [19, 14]].map(([hour, orders]) => ({ hour, orders })),
  offers: [{ promotionId: 1, orders: 12, customers: 12, sales: 2210, given: 360, lastUsedAt: day(-1) }, { promotionId: 7, orders: 1, customers: 1, sales: 95, given: 5, lastUsedAt: day(-3) }],
  rewards: [{ promotionId: 7, userId: 21, customer: "Asha", level: 500, code: "ASHA500", earnedAt: day(-9), completedSpend: 615, usedOnOrder: "SAMPLE-20261226-0004", usedAt: day(-3), saved: 5 }, { promotionId: 8, userId: 22, customer: "Ravi", level: 500, code: "RAVI500", earnedAt: day(-2), completedSpend: 540, usedOnOrder: null }, { promotionId: 9, userId: 23, customer: "Meena", level: 500, code: "MEENA500", earnedAt: day(0), completedSpend: 380, usedOnOrder: null }],
  uses: [{ id: 3, promotionId: 1, title: "₹30 off", code: "WELCOME30", customer: "Customer ending 4321", orderNumber: "SAMPLE-20261229-0011", location: places[0].name, placedAt: day(-1), total: 170, saved: 30, status: "COUNTED" }, { id: 2, promotionId: 1, title: "₹30 off", code: "WELCOME30", customer: "Kiran", orderNumber: "SAMPLE-20261228-0002", location: places[0].name, placedAt: day(-2), total: 220, saved: 30, status: "CANCELLED" }, { id: 1, promotionId: 7, title: "Reward", code: "ASHA500", customer: "Asha", orderNumber: "SAMPLE-20261226-0004", location: places[0].name, placedAt: day(-3), total: 95, saved: 5, status: "COUNTED" }] };
const browser = await chromium.launch();
async function look(page, name) { await page.waitForTimeout(350); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png` }); }
async function open(role, width, height, path, state, { answers = results, active = places[0] } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block", hasTouch: width < 900, isMobile: width < 700 }), sent = [];
  const user = { id: 1, name: "Sample Person", role, isAdmin: role === "ADMIN", customerCompany: { id: 1, name: "Sample Company" }, companyId: 1, locations: places, defaultLocation: active };
  await context.addInitScript(([user, active]) => { localStorage.setItem("user", JSON.stringify({ ...user, info: user, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(active)); }, [user, active]);
  await context.route("https://api.broandbro.in/**", route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method(), give = (json, status = 200) => route.fulfill({ json, status, headers });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/auth/me") return give(user);
    if (path === "/auth/me/milestones") return give([{ milestoneAmount: 500, couponCode: "ASHA500", discountPct: 5, maxCap: 50, expiresAt: day(26), isValid: true, valid: true }]);
    if (path === "/auth/me/milestone-progress") return give({ spent: 615, levels: state.levels.filter(l => l.isActive).map(l => ({ amount: l.thresholdAmount, ...l })) });
    if (path.startsWith("/api/locations")) return give(places);
    if (method !== "GET") sent.push([method, path, request.postData() ? request.postDataJSON() : null]);
    if (path === "/api/admin/promotions/results") return answers ? give(answers) : give({ error: "x" }, 500);
    const id = Number(path.match(/\/(\d+)(\/toggle)?$/)?.[1]);
    if (path.startsWith("/api/admin/promotions")) {
      if (method === "GET") return give(state.promotions);
      if (method === "PATCH") { const p = state.promotions.find(p => p.id === id); p.isActive = !p.isActive; return give(p); }
      if (method === "DELETE") { state.promotions = state.promotions.filter(p => p.id !== id); return route.fulfill({ status: 204, headers }); }
      return give({ id: 99 }, 201);
    }
    if (path.startsWith("/api/admin/milestones")) {
      if (method === "PATCH") { const l = state.levels.find(l => l.id === id); l.isActive = !l.isActive; return give(l); }
      return method === "GET" ? give(state.levels) : give({}, 201);
    }
    if (path === "/categories") return give([{ id: 1, name: "Rice" }]);
    return give(path.startsWith("/api/analytics") || path.includes("dashboard") ? {} : []);
  });
  const page = await context.newPage(); page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
  await page.goto(origin + path); return { page, context, sent };
}
try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1100], [1280, 800]]) {
    const { page, context, sent } = await open("SUPER_ADMIN", width, height, "/admin/promotions", fresh()), sheet = page.getByRole("dialog"), button = name => page.getByRole("button", { name });
    await page.getByText("paid on orders that used an offer").waitFor(); await page.getByText("18% of your ₹38,440 sales").waitFor(); await look(page, `${width}-1-offers`);
    await page.getByText("Average order is ₹124").waitFor(); await page.getByText("Quietest 3 pm to 6 pm, 37 orders").waitFor();
    // Personal codes are not offers, and a used-up offer isn't live.
    await button(/WELCOME30/).waitFor(); assert.equal(await page.getByText("ASHA500").count(), 0);
    await button("Used up 1").click(); await button(/FIRST100/).waitFor(); assert.equal(await button(/WELCOME30/).count(), 0); await button("All 6").click();
    await button(/WELCOME30/).scrollIntoViewIfNeeded(); await look(page, `${width}-2-list`);
    await page.getByRole("switch", { name: "WELCOME30 on" }).click(); await button("Off 2").waitFor(); assert.equal(sent.at(-1)[1], "/api/admin/promotions/1/toggle"); await page.getByRole("switch", { name: "WELCOME30 on" }).click(); await button("Off 1").waitFor();
    // How one offer works and the orders behind it. A used offer can't be deleted.
    await button(/WELCOME30/).click(); await sheet.getByText("Customers placing their first order").waitFor(); await sheet.getByText("Customer ending 4321").waitFor(); await look(page, `${width}-3-detail`);
    await sheet.getByRole("button", { name: "Delete" }).click(); await sheet.getByText("it stays in your records").waitFor(); await sheet.getByRole("button", { name: "OK" }).click();
    await sheet.getByRole("button", { name: "Edit" }).click(); await sheet.getByRole("button", { name: "New customers", pressed: true }).waitFor(); await sheet.getByRole("button", { name: "Close" }).click(); await sheet.getByRole("button", { name: "Close" }).click(); await sheet.waitFor({ state: "hidden" });
    await button(/COMEBACK15/).click(); await sheet.getByRole("button", { name: "Delete" }).click(); await sheet.getByText("Delete COMEBACK15?").waitFor(); await sheet.getByRole("button", { name: "Delete" }).click(); await sheet.waitFor({ state: "hidden" }); assert.deepEqual(sent.at(-1).slice(0, 2), ["DELETE", "/api/admin/promotions/3"]);
    // A goal fills the form in from the orders.
    await button(/Fill quiet hours/).click(); await sheet.getByText("10% of ₹200 is ₹20. The customer pays ₹180. You never give more than ₹40 on one order.").waitFor(); await look(page, `${width}-4-form`);
    await sheet.getByRole("button", { name: "Saturday" }).scrollIntoViewIfNeeded(); await sheet.getByRole("button", { name: "Saturday" }).click(); assert.equal(await sheet.getByLabel("From").inputValue(), "15:00"); await look(page, `${width}-5-hours`);
    await sheet.getByRole("button", { name: "Been away" }).click(); await sheet.getByLabel("Days since their last order, at least").fill("45"); await sheet.getByLabel("Days since their last order, at least").scrollIntoViewIfNeeded(); await look(page, `${width}-6-who`);
    await sheet.getByRole("button", { name: "Sample Heights" }).click();
    await sheet.getByRole("button", { name: "Create promotion" }).click(); await sheet.getByText("Enter a coupon code.").waitFor(); await sheet.getByRole("button", { name: "No code" }).click(); await sheet.getByRole("button", { name: "Create promotion" }).click(); await sheet.waitFor({ state: "hidden" });
    const [method, , body] = sent.at(-1); assert.equal(method, "POST"); assert.equal(body.promoType, "AUTOMATIC_DISCOUNT"); assert.deepEqual(body.scopes, [{ scopeType: "RESTAURANT", scopeId: 1 }, { scopeType: "RESTAURANT", scopeId: 2 }]);
    assert.deepEqual(body.rules.map(r => [r.ruleType, JSON.parse(r.params)]), [["INACTIVE_DAYS", { days: 45 }], ["TIME_WINDOW", { days: [1, 2, 3, 4, 5, 6], from: "15:00", to: "18:00" }]]);
    // Milestones: the levels, and who earned what from which order.
    await page.getByRole("tab", { name: "Milestones" }).click(); await page.getByText("3 earned, 1 used, ₹5 given").waitFor(); await page.getByText("Spend more, earn a code").scrollIntoViewIfNeeded(); await look(page, `${width}-7-milestones`);
    await button("Edit ₹500 level").click(); await sheet.getByText("That is 10% of what they spent (₹50 ÷ ₹500).").waitFor(); await look(page, `${width}-8-level`); await sheet.getByLabel("They get").fill("6"); await sheet.getByRole("button", { name: "Save level" }).click(); await sheet.waitFor({ state: "hidden" }); assert.deepEqual(sent.at(-1), ["PUT", "/api/admin/milestones/1", { thresholdAmount: 500, discountPct: 6, maxCap: 50, validityDays: 30, isActive: true }]);
    await page.getByRole("switch", { name: "₹10,000 level on" }).click(); await page.waitForTimeout(200); assert.equal(sent.at(-1)[1], "/api/admin/milestones/5/toggle");
    await button("Waiting 1").click(); await button(/MEENA500/).waitFor(); assert.equal(await button(/Ravi/).count(), 0); await button("All 3").click(); await button(/Asha/).scrollIntoViewIfNeeded(); await look(page, `${width}-9-codes`);
    await button(/Asha/).click(); await sheet.getByText("on order SAMPLE-20261226-0004").waitFor(); await look(page, `${width}-10-earned`); await sheet.getByRole("button", { name: "Close" }).click();
    await page.getByRole("tab", { name: "Orders" }).click(); await button(/Kiran.*Cancelled/).waitFor(); await button("Cancelled 1").click(); assert.equal(await button(/Asha/).count(), 0); await button("All 3").click(); await look(page, `${width}-11-orders`); await context.close();
  }
  // The old address opens the milestones. Without results the offers still work. With nothing, it says so.
  const old = await open("ADMIN", 390, 844, "/admin/milestones", fresh()); await old.page.getByRole("tab", { name: "Milestones", selected: true }).waitFor(); await look(old.page, "admin-milestones"); await old.context.close();
  const down = await open("SUPER_ADMIN", 390, 844, "/admin/promotions", fresh(), { answers: null }); await down.page.getByText("Results from your orders didn't load.").waitFor(); await down.page.getByRole("button", { name: /WELCOME30/ }).waitFor(); await down.page.getByRole("button", { name: /Raise the order value/ }).click(); await down.page.getByRole("dialog").getByText("10% of ₹150 is ₹15.").waitFor(); await look(down.page, "no-results"); await down.context.close();
  const empty = await open("SUPER_ADMIN", 390, 844, "/admin/promotions", { promotions: [], levels: [] }, { answers: { days: 30, orders: { count: 0, sales: 0, withOffer: 0, offerSales: 0, given: 0 }, customers: { total: 0, firstOrders: 0, regulars: 0, away: 0 }, hours: [], offers: [], rewards: [], uses: [] } }); await empty.page.getByText("No offers yet").waitFor(); await look(empty.page, "empty"); await empty.context.close();
  // The customer sees the levels that are really on offer.
  const customer = await open("CUSTOMER", 390, 844, "/milestones", fresh()); await customer.page.getByText("₹385 more in completed orders unlocks 8% off, up to ₹100.").waitFor(); await customer.page.getByText("Spend ₹5,000").waitFor(); assert.equal(await customer.page.getByText("Spend ₹10,000").count(), 0); await look(customer.page, "customer-milestones"); await customer.context.close();
  console.log("promotions check passed");
} finally { await browser.close(); }
