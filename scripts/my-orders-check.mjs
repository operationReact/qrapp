// The customer's orders page with a stand-in server: every filter, status and action. No real API is called.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", active: true, selectedByUser: true }, other = { id: 2, name: "Lake View", active: true };
const person = { id: 9, name: "Sample", role: "CUSTOMER", phone: "+910000000000", customerCompany: { id: 1, name: "Sample", active: true }, defaultLocation: location, locations: [location] };
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const ago = (days, clock) => `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - days * 864e5))}T${clock}:00`;
const art = (name) => `${origin}/hero-cards/${name}.webp`;
const line = (itemId, name, price, picture, quantity = 1, isVeg = true) => ({ itemId, name, price, quantity, isVeg, imageUrl: picture ? art(picture) : null });
const dosa = line(1, "Masala Dosa", 90, "dosa"), curry = line(2, "Paneer Butter Masala with a long name", 110, "curry"), juice = line(3, "Orange Juice", 60, "juice"), burger = line(4, "Veg Burger", 69, "veg-burger"), raita = line(5, "Raita", 25, "raita"), plain = line(6, "Chicken Curry", 140, null, 2, false);
const order = (id, status, items, days, clock, extra = {}) => ({ id, status, items, createdAt: ago(days, clock), orderNumber: `MEENAKSHI_TOWERS-${ago(days, clock).slice(0, 10).replaceAll("-", "")}-${String(id).padStart(4, "0")}`, locationId: 1, locationName: location.name, total: items.reduce((sum, item) => sum + item.price * item.quantity, 0), paymentStatus: "PAID", paymentMethod: "RAZORPAY", preOrder: false, cancellable: ["ORDER_PLACED", "PRE_ORDERED"].includes(status), invoiceAvailable: status === "COMPLETED", refunds: [], ...extra });
const stall = { paymentStatus: "PENDING", paymentMethod: "PAY_AT_STALL" };
const start = () => [
  order(11, "PRE_ORDERED", [curry], 0, "19:50", { preOrder: true, scheduledAt: ago(-2, "13:00"), paymentMethod: "WALLET" }), order(8, "ORDER_PLACED", [juice], 0, "19:44"), order(7, "PREPARING", [dosa, raita], 0, "19:40", { paymentMethod: "WALLET" }),
  order(5, "READY", [juice], 0, "19:22", stall), order(4, "READY", [burger], 1, "14:47", stall), order(3, "COMPLETED", [dosa, plain], 1, "14:45", { paymentMethod: "PAY_AT_STALL" }), order(6, "COMPLETED", [raita], 2, "13:10", { locationId: 2, locationName: other.name }),
  order(9, "CANCELLED", [curry], 4, "13:20", { refundStatus: "PENDING", refundAmount: 110, cancelledAt: ago(4, "13:25"), refundRequestedAt: ago(4, "13:26"), cancelReason: "Cancelled by customer", refunds: [{ providerRefundId: "rfnd_SAMPLE00000001", paymentId: "pay_SAMPLE", paymentAmount: 110, paymentMethod: "upi" }] }),
  order(2, "CANCELLED", [dosa], 6, "12:04", { paymentMethod: "WALLET", refundStatus: "REFUNDED", refundAmount: 90, cancelledAt: ago(6, "12:05"), refundRequestedAt: ago(6, "12:05"), refundCompletedAt: ago(6, "12:05") }), order(1, "CANCELLED", [burger], 8, "17:30", { ...stall, refundStatus: "NOT_REQUIRED" }),
];
const menu = [{ id: 1, name: "Masala Dosa", price: 95, available: true, locationId: 1, category: { id: 1, name: "Breakfast" }, imageUrl: art("dosa") }, { id: 6, name: "Chicken Curry", price: 140, available: false, locationId: 1, category: { id: 1, name: "Meals" } }, { id: 5, name: "Raita", price: 25, available: true, locationId: 1, category: { id: 1, name: "Sides" }, imageUrl: art("raita") }];
const day = ago(-2, "13:00").slice(0, 10), schedule = { rules: { enabled: true, leadDays: 1, capacity: 0, cutoff: "18:00", weekends: true }, earliestDate: ago(-1, "00:00").slice(0, 10), maxDate: ago(-7, "00:00").slice(0, 10), date: day, periods: [{ id: "lunch", name: "Lunch" }], slots: [{ time: "13:00", remaining: 1, available: true, period: "lunch" }, { time: "13:30", remaining: 1, available: true, period: "lunch" }] };
const browser = await chromium.launch({ headless: true });

async function open(width, height, { orders = start(), fail = false, calm = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, reducedMotion: calm ? "reduce" : "no-preference", locale: "en-IN", timezoneId: "Asia/Kolkata", serviceWorkers: "block" });
  await context.addInitScript(({ person, location }) => { if (!localStorage.getItem("user")) { localStorage.setItem("active-location", JSON.stringify(location)); localStorage.setItem("user", JSON.stringify({ ...person, token: "fixture-not-a-real-token", info: person })); } }, { person, location });
  const server = { orders, fail, refuse: false, sent: [] };
  await context.route("https://api.broandbro.in/**", (route) => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/orders/me" && server.fail) return route.abort();
    if (path.endsWith("/invoice")) { server.sent.push(path); return route.fulfill({ body: "%PDF-1.4", contentType: "application/pdf", headers }); }
    if (path.endsWith("/cancel")) { server.sent.push(path); if (server.refuse) return route.fulfill({ status: 400, json: { message: "This order can no longer be cancelled because the kitchen has started preparing it." }, headers }); server.orders = server.orders.map((item) => path.includes(`/${item.id}/`) ? { ...item, status: "CANCELLED", cancellable: false, refundStatus: "PENDING", refundRequestedAt: ago(0, "19:55"), cancelledAt: ago(0, "19:55") } : item); return route.fulfill({ json: {}, headers }); }
    const json = path === "/auth/me" ? person : path === "/orders/me" ? server.orders : path === "/orders/pre-order/schedule" ? schedule : path === "/menu" ? menu : path === "/api/locations/public" ? [location, other] : path === "/wallet/balance" ? { balance: 0 } : [];
    return route.fulfill({ json, headers });
  });
  const page = await context.newPage(); page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
  await page.goto(origin + "/orders"); const root = page.getByTestId("customer-orders"); await root.waitFor();
  return { context, page, root, server, cards: root.getByTestId("customer-order-card"), sheet: page.getByRole("dialog"), filter: (name) => root.getByRole("group", { name: "Filter orders" }).getByRole("button", { name }) };
}
async function look(page, area, name) {
  await page.evaluate(() => document.fonts.ready);
  const found = await area.evaluate((el) => ({ wide: document.documentElement.scrollWidth > innerWidth, small: [...el.querySelectorAll("button,a,summary")].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((b) => b.textContent || b.ariaLabel), tiny: [...el.querySelectorAll("*")].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && parseFloat(getComputedStyle(n).fontSize) < 13).map((n) => n.textContent), cut: [...el.querySelectorAll(".mo-filters button,.mo-board strong,.mo-card b,.mo-steps li,.mo-do button")].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent) }));
  assert.deepEqual(found, { wide: false, small: [], tiny: [], cut: [] }, name);
  await page.screenshot({ path: `${out}/${name}.png` });
}

try {
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [412, 915], [1280, 800]]) {
    const { context, page, root, cards, sheet, filter } = await open(width, height), close = async () => { await sheet.getByRole("button", { name: "Close" }).click(); await sheet.waitFor({ state: "detached" }); };
    const board = root.getByTestId("ready-board"); await board.getByText("₹129").waitFor(); assert.match(await board.innerText(), /Yesterday/, "An older ready order says its day");
    await root.getByText("₹95").waitFor(); assert.equal(await root.locator(".mo-again-shelf li").count(), 2, "Only dishes this food court serves now");
    await look(page, root, `all-${width}`); await page.screenshot({ path: `${out}/all-full-${width}.png`, fullPage: true });
    await board.getByRole("button", { name: "I’m at the counter" }).click(); await board.getByText("Show this at the counter").waitFor(); await look(page, root, `sign-${width}`); await board.getByRole("button", { name: "Done" }).click();

    await filter(/Active 5/).click(); assert.equal(await cards.count(), 5); assert.equal(await cards.first().getAttribute("data-status"), "READY"); await look(page, root, `active-${width}`);
    assert.equal(await cards.locator(".mo-card-now b").evaluateAll((all) => new Set(all.map((el) => getComputedStyle(el).color)).size), 4, "Each status has its own colour");
    for (const [name, number] of [["Ready 2", 2], ["Cooking 1", 1], ["Placed 1", 1], ["To confirm 1", 1], ["All 5", 5]]) { await root.getByRole("group", { name: "Active order status" }).getByRole("button", { name, exact: true }).click(); assert.equal(await cards.count(), number, name); }
    await filter(/Collected 2/).click(); assert.equal(await cards.count(), 2); await look(page, root, `collected-${width}`);
    await cards.first().locator(".mo-row-main").click(); await sheet.getByRole("button", { name: "Invoice" }).waitFor(); await sheet.getByLabel("Non-vegetarian").waitFor(); await look(page, sheet, `sheet-collected-${width}`); await close();
    await filter(/Cancelled 3/).click(); assert.equal(await cards.count(), 3); await root.getByText("₹110 is on its way to your bank").waitFor(); await root.getByText("₹90 is back in your wallet").waitFor(); await root.getByText(/nothing.was.paid/).waitFor(); await root.getByText("₹110 is coming back to you").waitFor(); await look(page, root, `cancelled-${width}`);
    await root.getByText("₹110 is on its way to your bank").click(); await sheet.getByText("Refund details").click(); await sheet.getByText("rfnd_SAMPLE00000001").waitFor(); await look(page, sheet, `sheet-refund-${width}`); await close();
    if (width < 1000) {
      assert.equal(await page.getByText("Food Court", { exact: true }).isVisible(), false, "No site bar on a phone");
      await page.evaluate(() => scrollTo(0, 900)); const top = await root.locator(".mo-top").boundingBox(); assert.ok(Math.abs(top.y) < 1.5, "The top stays in reach"); await root.getByRole("link", { name: "Home" }).click(); await page.waitForURL(origin + "/");
    }
    await context.close();
  }

  // A payment left unfinished never looks like an order the kitchen has, and a change made by the kitchen shows by itself.
  for (const width of [320, 390]) { const { context, page, root, cards, sheet, server } = await open(width, 844, { orders: [order(8, "ORDER_PLACED", [juice], 0, "19:44"), order(7, "ORDER_PLACED", [dosa], 0, "14:46", { paymentStatus: "PENDING" })] });
    await root.getByRole("group", { name: "Filter orders" }).getByRole("button", { name: /Active 2/ }).click(); assert.equal(await cards.last().getAttribute("data-status"), "UNPAID"); await cards.last().getByText("Payment not finished").waitFor();
    assert.equal(await cards.last().getByText(/kitchen will start/).count(), 0); await root.getByRole("button", { name: "Not paid 1", exact: true }).waitFor(); await look(page, root, `unpaid-${width}`);
    await cards.last().click(); await sheet.getByText(/hasn’t reached the kitchen/).waitFor(); await look(page, sheet, `sheet-unpaid-${width}`); await sheet.getByRole("button", { name: "Close" }).click(); await sheet.waitFor({ state: "detached" });
    if (width === 390) { server.orders = server.orders.map((item) => (item.id === 8 ? { ...item, status: "PREPARING" } : item)); await cards.first().getByText("Being made right now").waitFor({ timeout: 20000 }); }
    await context.close(); }

  // The phone's own back: closes the open order first, keeps the filter, then leaves the page.
  { const view = await open(390, 844), { page, sheet, cards } = view;
    await page.evaluate(() => { history.replaceState(history.state, "", "/wallet"); }); await page.goto(origin + "/wallet"); await page.goto(origin + "/orders"); await view.filter(/Cancelled/).click(); await cards.first().locator(".mo-row-main").click(); await sheet.waitFor(); assert.match(page.url(), /show=cancelled&order=9/);
    await page.goBack(); await sheet.waitFor({ state: "detached" }); assert.match(page.url(), /\/orders\?show=cancelled$/); assert.equal(await cards.count(), 3);
    await cards.first().locator(".mo-row-main").click(); await sheet.getByRole("button", { name: "Close" }).click(); await sheet.waitFor({ state: "detached" }); await page.waitForURL(/\/orders\?show=cancelled$/);
    await cards.first().locator(".mo-row-main").click(); await sheet.getByRole("button", { name: "Get help" }).click(); await page.waitForURL(/support\/new/); await page.goBack(); await sheet.waitFor(); await page.goBack(); await sheet.waitFor({ state: "detached" });
    await page.goBack(); await page.waitForURL(/wallet/);
    await page.goto(origin + "/orders?show=collected&order=3"); await sheet.waitFor(); await sheet.getByRole("button", { name: "Close" }).click(); await page.waitForURL(/\/orders\?show=collected$/); assert.equal(await cards.count(), 2);
    await view.context.close(); }

  const { context, page, root, server, cards, sheet, filter } = await open(390, 844);
  // Cancel: refused first, then done; the order moves to Cancelled with its refund.
  await filter(/Active/).click(); await cards.filter({ hasText: "#8" }).click();
  server.refuse = true; await sheet.getByRole("button", { name: "Cancel order" }).click(); await look(page, sheet, "sheet-ask"); await sheet.getByRole("button", { name: "Yes, cancel" }).click(); await sheet.getByText("Not cancelled").waitFor();
  server.refuse = false; await sheet.getByRole("button", { name: "Cancel order" }).click(); await sheet.getByRole("button", { name: "Yes, cancel" }).click(); await sheet.getByText("₹60 is on its way to your bank").waitFor(); assert.equal(server.sent.length, 2);
  await sheet.getByRole("button", { name: "Close" }).click(); await filter(/Active 4/).waitFor(); await filter(/Cancelled 4/).waitFor();
  // A pre-order: its pickup time can be changed, and it cannot be put in today's cart.
  await cards.filter({ hasText: "#11" }).click(); assert.equal(await sheet.getByRole("button", { name: "Order again" }).count(), 0); await look(page, sheet, "sheet-pre-order"); await sheet.getByRole("button", { name: "Change time" }).click(); await page.getByRole("heading", { name: /Reschedule pickup/ }).waitFor(); await page.keyboard.press("Escape");
  // Invoice, one-tap dish, and ordering again from another food court.
  await filter(/Collected/).click(); await cards.first().locator(".mo-row-main").click(); const file = page.waitForEvent("download"); await sheet.getByRole("button", { name: "Invoice" }).click(); assert.match((await file).suggestedFilename(), /^BroAndBro-Invoice-.*0003\.pdf$/); await sheet.getByRole("button", { name: "Close" }).click(); await sheet.waitFor({ state: "detached" });
  await filter(/All/).click(); await root.getByRole("button", { name: /^Add Masala Dosa/ }).click(); await root.getByText("1 item, ₹95").waitFor(); await page.screenshot({ path: `${out}/cart.png` });
  await filter(/Collected/).click(); await root.getByRole("button", { name: "Order Raita again" }).click(); await page.getByText("Your food court changes to Lake View.").waitFor(); await page.getByRole("button", { name: "Add to cart" }).click(); await page.waitForURL(/\/cart/);
  await page.goto(origin + "/orders"); await filter(/Active/).click(); await cards.first().click(); await sheet.getByRole("button", { name: "Get help" }).click(); await page.waitForURL(/support\/new.*orderId=/);
  await context.close();

  // Many orders, none, and no connection.
  { const many = Array.from({ length: 40 }, (_, i) => order(100 + i, "COMPLETED", [dosa], i % 28, "12:00")); const view = await open(390, 844, { orders: many }); await view.root.getByRole("button", { name: "Show 15 more" }).click(); assert.equal(await view.cards.count(), 30); await view.filter(/Cancelled 0/).click(); await view.root.getByText("No cancelled orders").waitFor(); await view.root.getByRole("button", { name: "Show all orders" }).click(); await view.cards.first().waitFor(); await view.context.close(); }
  { const view = await open(390, 844, { orders: Array.from({ length: 6 }, (_, i) => order(20 + i, "READY", [i % 2 ? dosa : burger], 0, "19:0" + i)) }); await view.root.getByText("All paid").waitFor(); await look(view.page, view.root, "many-ready"); await view.root.getByRole("button", { name: "2 more ready" }).click(); assert.equal(await view.cards.count(), 6); await view.context.close(); }
  { const view = await open(390, 844, { orders: [...Array.from({ length: 3 }, (_, i) => order(3 + i, "READY", [[juice], [burger], [dosa]][i], 1, "19:0" + i, stall)), ...Array.from({ length: 8 }, (_, i) => order(20 + i, "ORDER_PLACED", [dosa], 0, "12:0" + i, stall))] }); await view.root.getByText("₹219").waitFor(); assert.equal(await view.root.locator(".mo-way li").count(), 4); await look(view.page, view.root, "busy"); await view.page.screenshot({ path: `${out}/busy-full.png`, fullPage: true }); await view.root.getByRole("button", { name: "4 more on the way" }).click(); assert.equal(await view.cards.count(), 11); await view.context.close(); }
  { const view = await open(390, 844, { orders: [] }); await view.root.getByRole("link", { name: "See the menu" }).waitFor(); await look(view.page, view.root, "empty"); await view.context.close(); }
  { const view = await open(390, 844, { fail: true }); await view.root.getByText("Couldn’t load your orders").waitFor({ timeout: 20000 }); await look(view.page, view.root, "offline"); view.server.fail = false; await view.root.getByRole("button", { name: "Try again" }).click(); await view.root.getByTestId("ready-board").waitFor(); await view.context.close(); }
  console.log("my orders page: ok");
} finally { await browser.close(); }
