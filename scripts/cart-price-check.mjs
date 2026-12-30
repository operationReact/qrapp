// A cart saved long ago must show today's prices, and must never open a payment for more than it shows.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out = process.env.SCREENSHOT_DIR || "/tmp/cart-price-check";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }) });
const location = { id: 2, name: "UrbanWrk Cafetaria-Meenakshi Towers", active: true, selectedByUser: true };
const company = { id: 2, name: "Fixture Company", active: true };
const oats = { id: 38, lineKey: "38", name: "Healthy Oat Meal", price: 1, quantity: 1, isVeg: true, locationId: 2 };
const dosa = { id: 107, lineKey: "107", name: "Masala Dosa", price: 59, quantity: 1, isVeg: true, locationId: 2 };

async function scene(width, { cart, check, order }) {
  const profile = { id: 901, name: "Fixture User", role: "CUSTOMER", phone: "+919000000001", locations: [location], defaultLocation: location, customerCompany: company };
  const context = await browser.newContext({ viewport: { width, height: 844 }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  await context.addInitScript(({ profile, location, cart }) => {
    if (!sessionStorage.getItem("fixture")) {
      localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" }));
      localStorage.setItem("active-location", JSON.stringify(location));
      localStorage.setItem("bro_cart_2", JSON.stringify(cart));
      sessionStorage.setItem("fixture", "1");
    }
    window.Razorpay = class { constructor(o) { window.__opened = o.order_id; } on() {} open() {} };
  }, { profile, location, cart });
  const seen = { orders: [], cancelled: 0, checks: 0, alerts: [] };
  await context.route("https://api.broandbro.in/**", async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "*", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    let json = [], status = 200;
    if (path === "/auth/me") json = profile;
    else if (path.includes("/customer-companies")) json = [company];
    else if (path.includes("/locations")) json = [location];
    else if (path === "/api/payment/config") json = { razorpayEnabled: true, walletEnabled: false, payAtStallEnabled: false };
    else if (path.includes("/wallet")) json = { balance: 0 };
    else if (path === "/api/combo-campaigns/evaluate") json = { campaigns: [], bestDiscountAmount: 0 };
    else if (path === "/api/promotions/checkout-eligible") json = { eligiblePromotions: [], ineligiblePromotions: [] };
    else if (path === "/api/cart/suggestions") json = { suggestions: [] };
    else if (path === "/orders/cart-check") { const answer = check(request.postDataJSON().items, ++seen.checks); status = answer.status ?? 200; json = answer.json; }
    else if (path.endsWith("/cancel")) { seen.cancelled++; json = {}; }
    else if (path === "/orders" && method === "POST") { const body = request.postDataJSON(); seen.orders.push(body); const answer = order(body); status = answer.status ?? 201; json = answer.json; }
    return route.fulfill({ status, json, headers });
  });
  const page = await context.newPage();
  page.on("dialog", (dialog) => { seen.alerts.push(dialog.message()); dialog.accept(); });
  await page.goto(origin + "/cart");
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  return { page, seen, close: () => context.close(), place: page.getByRole("button", { name: /Place Order/ }) };
}

const priced = (prices) => (items) => ({ json: items.map(({ itemId }) => ({ itemId, available: prices[itemId] != null, unitPrice: prices[itemId] ?? null })) });
const payment = (paise) => ({ json: { orderId: 31, orderNumber: "FIXTURE", paymentMethod: "RAZORPAY", payment: { rzpOrderId: "order_fixture", key: "rzp_test_fixture", amount: paise } } });

try {
  for (const width of [320, 390, 1280]) {
    // The dish went from ₹1 to ₹50: the cart says so before anything is paid, and the payment is for what it shows.
    let s = await scene(width, { cart: [oats, dosa], check: priced({ 38: 50, 107: 59 }), order: () => payment(10900) });
    await s.page.getByTestId("cart-changes").getByText(/Healthy Oat Meal is now ₹50.00 \(was ₹1.00\)/).waitFor();
    assert.match(await s.place.innerText(), /₹109\.00/);
    await s.page.screenshot({ path: `${out}/${width}-price-changed.png`, animations: "disabled" });
    const wide = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(wide <= 1, `page is ${wide}px too wide at ${width}`);
    await s.place.click();
    await s.page.waitForFunction(() => window.__opened === "order_fixture");
    assert.equal(s.seen.orders[0].expectedTotal, 109);
    await s.close();

    // The dish left the menu: no order until it is removed.
    s = await scene(width, { cart: [oats, dosa], check: priced({ 107: 59 }), order: () => payment(5900) });
    await s.page.getByText("Healthy Oat Meal isn't on the menu now").waitFor();
    assert(await s.place.isDisabled());
    await s.page.screenshot({ path: `${out}/${width}-off-the-menu.png`, animations: "disabled" });
    await s.page.getByRole("button", { name: "Remove it to continue" }).click();
    await s.page.getByTestId("cart-changes").waitFor({ state: "detached" });
    assert.match(await s.place.innerText(), /₹59\.00/);
    await s.place.click();
    await s.page.waitForFunction(() => window.__opened === "order_fixture");
    assert.equal(s.seen.orders[0].items.length, 1);
    await s.close();
  }

  // The price changed while the page was open: the server refuses, the cart catches up, the next try goes through.
  let s = await scene(390, { cart: [oats], check: (items, call) => priced({ 38: call === 1 ? 1 : 50 })(items),
    order: ({ expectedTotal }) => (expectedTotal === 50 ? payment(5000) : { status: 409, json: { code: "PRICE_CHANGED", message: "The total is now ₹50, not ₹1." } }) });
  await s.place.click();
  await s.page.getByTestId("cart-changes").waitFor();
  assert.match(s.seen.alerts[0], /₹50, not ₹1/);
  assert.equal(await s.page.evaluate(() => window.__opened), undefined);
  await s.place.click();
  await s.page.waitForFunction(() => window.__opened === "order_fixture");
  await s.close();

  // A server without these checks that asks for ₹50 on a ₹1 cart (the reported bug): Razorpay must not open.
  s = await scene(390, { cart: [oats], check: () => ({ status: 404, json: {} }), order: () => payment(5000) });
  await s.place.click();
  await s.page.waitForTimeout(800);
  assert.equal(await s.page.evaluate(() => window.__opened), undefined);
  assert.equal(s.seen.cancelled, 1);
  assert.match(s.seen.alerts[0], /nothing was charged/);
  await s.close();

  // The check itself failing must not stop an ordinary order.
  s = await scene(390, { cart: [dosa], check: () => ({ status: 500, json: {} }), order: () => payment(5900) });
  await s.place.click();
  await s.page.waitForFunction(() => window.__opened === "order_fixture");
  await s.close();
  console.log("Cart prices passed");
} finally { await browser.close(); }
