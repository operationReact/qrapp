// The page after checkout, with a stand-in kitchen that moves the order on. No real API is called.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", addressLine1: "Block B", addressLine2: "floor 1", city: "Hyderabad", operatorName: "Spicy Treatz", active: true, selectedByUser: true };
const person = { id: 9, name: "Sample", role: "CUSTOMER", phone: "+910000000000", customerCompany: { id: 1, name: "Sample", active: true }, defaultLocation: location, locations: [location] };
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const number = "MEENAKSHI_TOWERS-20261226-0042";
const base = { id: 42, orderNumber: number, status: "ORDER_PLACED", paid: false, total: 240, locationId: 1, locationName: location.name, createdAt: "2026-12-26T13:50:00", startedAt: null, readyAt: null, pickupAt: null, secondsInStatus: 20,
  items: [{ name: "Masala Dosa with a fairly long name", quantity: 2, imageUrl: origin + "/hero-cards/dosa.webp", category: "Breakfast", packed: false, ready: false }, { name: "Orange Juice", quantity: 1, imageUrl: origin + "/hero-cards/juice.webp", category: "Juices", packed: false, ready: false }, { name: "Veg Biryani", quantity: 1, imageUrl: null, category: "Meals", packed: false, ready: false }] };
const browser = await chromium.launch({ headless: true });

async function open(width, height, { state, live = [], all = [], calm = true }) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, reducedMotion: calm ? "reduce" : "no-preference", locale: "en-IN", timezoneId: "Asia/Kolkata", serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
  await context.addInitScript(({ person, location }) => {
    localStorage.setItem("active-location", JSON.stringify(location)); localStorage.setItem("user", JSON.stringify({ ...person, token: "fixture-not-a-real-token", info: person }));
  }, { person, location });
  const kitchen = { live, all, sent: [], refuse: false };
  await context.route("https://api.broandbro.in/**", (route) => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/cancel")) { kitchen.sent.push(path); if (kitchen.refuse) return route.fulfill({ status: 400, json: { message: "This order can no longer be cancelled because the kitchen has started preparing it." }, headers }); kitchen.live = []; kitchen.all = [{ ...base, paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL", status: "CANCELLED" }]; return route.fulfill({ json: {}, headers }); }
    const json = path === "/auth/me" ? person : path === "/orders/me/live" ? kitchen.live : path === "/orders/me" ? kitchen.all : path === "/api/locations/public" ? [location] : path === "/wallet/balance" ? { balance: 0 } : [];
    return route.fulfill({ json, headers });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
  await page.goto(origin + "/success");
  if (state) { await page.getByTestId("order-placed").waitFor(); await page.evaluate((state) => history.replaceState({ ...history.state, ...state }, ""), state); await page.reload(); } // what checkout hands over also survives a reload
  const root = page.getByTestId("order-placed"); await root.waitFor();
  return { context, page, root, kitchen };
}
const stall = { paymentMethod: "PAY_AT_STALL", orderNumber: number, orderId: 42, awardedCoupons: ["BRO50-7QK2"] };
const grounds = new Set();
async function look(page, root, name) {
  await page.evaluate(() => document.fonts.ready);
  const found = await root.evaluate((el) => ({ wide: document.documentElement.scrollWidth > innerWidth, small: [...el.querySelectorAll("button,a")].filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent), tiny: [...el.querySelectorAll("*")].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && !n.closest(".sr-only") && parseFloat(getComputedStyle(n).fontSize) < 13).map((n) => n.textContent), cut: [...el.querySelectorAll("h1,.op-number strong,.op-number span,.op-steps b,.op-actions a")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map((n) => n.textContent) }));
  assert.deepEqual(found, { wide: false, small: [], tiny: [], cut: [] }, name);
  grounds.add(await root.evaluate((el) => getComputedStyle(el.querySelector(".op-stage")).backgroundColor));
  await page.screenshot({ path: `${out}/${name}.png` });
}
const status = (root, value) => root.and(root.page().locator(`[data-status=${value}]`)).waitFor({ timeout: 9000 });

try {
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [412, 915], [1280, 800]]) {
    const { context, page, root, kitchen } = await open(width, height, { state: stall, live: [base] });
    await root.getByText("Pay ₹240 at the stall").waitFor();
    assert.match(await root.innerText(), /#42/); assert.match(await root.innerText(), /Order’s in!/); assert.doesNotMatch(await root.innerText(), /preparing your/);
    await look(page, root, `placed-${width}`);
    await page.screenshot({ path: `${out}/placed-full-${width}.png`, fullPage: true });
    await root.getByRole("button", { name: `Copy order number ${number}` }).click(); await root.getByText("Copied").waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), number);
    const lid = root.locator(".op-cloche"); assert.equal(await lid.getAttribute("aria-pressed"), "false");
    await lid.click(); assert.equal(await lid.getAttribute("aria-pressed"), "true"); await look(page, root, `open-${width}`);
    await root.getByRole("button", { name: /4 items/ }).click(); await root.getByText("Veg Biryani", { exact: true }).waitFor();
    await root.getByRole("button", { name: "Show it" }).click(); await root.getByRole("button", { name: "Copy", exact: true }).waitFor();
    if (width === 390 || width === 1280) {
      kitchen.live = [{ ...base, status: "PREPARING", startedAt: "2026-12-26T13:55:00" }]; await status(root, "PREPARING"); await root.getByText("It’s cooking!").first().waitFor(); await page.evaluate(() => scrollTo(0, 0));
      assert.equal(await root.getByRole("button", { name: "Cancel order" }).count(), 0, "No cancelling once the kitchen has started"); await look(page, root, `cooking-${width}`);
      kitchen.live = [{ ...base, status: "READY", startedAt: "2026-12-26T13:55:00", readyAt: "2026-12-26T14:05:00" }]; await status(root, "READY"); assert.equal(await lid.getAttribute("aria-pressed"), "true"); await look(page, root, `ready-${width}`);
      kitchen.live = []; kitchen.all = [{ ...base, status: "COMPLETED", paymentStatus: "PAID", paymentMethod: "PAY_AT_STALL" }]; await status(root, "COMPLETED"); await root.getByText("₹240 paid").waitFor(); await look(page, root, `done-${width}`);
    }
    await context.close();
  }

  // Cancelling: refused once, then done. The page turns, and says that nothing was charged.
  { const { context, page, root, kitchen } = await open(390, 844, { state: stall, live: [base] });
    const cancel = async () => { await root.getByRole("button", { name: "Cancel order" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "Yes, cancel" }).click(); };
    kitchen.refuse = true; await cancel(); await root.getByText("Not cancelled").waitFor();
    kitchen.refuse = false; await cancel(); await status(root, "CANCELLED"); await root.getByText("You were not charged.").first().waitFor(); await look(page, root, "cancelled"); assert.equal(kitchen.sent.length, 2);
    await context.close(); }

  // A pre-order for another day is not in the live list.
  { const { context, page, root } = await open(390, 844, { state: { paymentMethod: "WALLET", preOrder: true, scheduledLabel: "Mon, 28 Dec 2026, 1:00 pm", orderNumber: number, orderId: 42 }, all: [{ ...base, status: "PRE_ORDERED", preOrder: true, paymentStatus: "PAID", paymentMethod: "WALLET", scheduledAt: "2026-12-28T13:00:00" }] });
    await root.getByText("₹240 paid").waitFor(); await root.getByText("Confirmed").waitFor(); await look(page, root, "pre-order"); await context.close(); }

  // Opened with nothing to show, and the lid pulled up with a finger while things move.
  { const { context, page, root } = await open(390, 844, { state: null }); await root.getByText("No order here").waitFor(); await page.screenshot({ path: `${out}/nothing.png` }); await context.close(); }
  { const { context, page, root } = await open(390, 844, { state: stall, live: [base], calm: false }); await page.waitForTimeout(1100); await page.screenshot({ path: `${out}/confetti.png` });
    const lid = root.locator(".op-cloche"), box = await lid.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height * .7;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 }); await page.screenshot({ path: `${out}/pulling.png` }); await page.mouse.move(x, y - 110, { steps: 5 }); await page.mouse.up();
    assert.equal(await lid.getAttribute("aria-pressed"), "true", "Pulling the lid up opens it"); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/pulled.png` });
    const foil = root.locator(".op-foil canvas"); await foil.scrollIntoViewIfNeeded(); const f = await foil.boundingBox(); await page.mouse.move(f.x + 6, f.y + 12); await page.mouse.down();
    for (const [part, row] of [[.95, 14], [.05, 26], [.95, 38], [.05, 50]]) await page.mouse.move(f.x + f.width * part, f.y + row, { steps: 8 });
    await page.screenshot({ path: `${out}/scratch.png` }); await page.mouse.up(); await root.locator(".op-scratch[data-won]").waitFor(); await context.close(); }
  assert.equal(grounds.size, 6, "Every status has its own colour");
  console.log("order placed page: ok");
} finally { await browser.close(); }
