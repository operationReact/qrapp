import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// A party goes to operators for a price, to one of them, and is paid. Also what our own products earn them. No real API is called; every name is made up.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR; await mkdir(out, { recursive: true });
const places = [{ id: 1, name: "Sample Tech Park", active: true }, { id: 2, name: "Sample Heights", active: true }, { id: 3, name: "Sample Towers", active: true }];
const operators = [["Sample Kitchen", 1], ["Test Foods", 2], ["Demo Caterers", 3]].map(([operatorName, id]) => ({ locationId: id, locationName: places[id - 1].name, operatorName }));
const browser = await chromium.launch({ headless: true }); let order, bids, sent;
const event = new Date(Date.now() + 9 * 864e5); event.setHours(19, 0, 0, 0); const local = `${event.getFullYear()}-${String(event.getMonth() + 1).padStart(2, "0")}-${String(event.getDate()).padStart(2, "0")}T19:00:00`;
const bidAt = (locationId, change) => { let bid = bids.find(b => b.locationId === locationId); if (!bid) { bid = { id: 50 + locationId, partyOrderId: 5, ...operators.find(o => o.locationId === locationId), status: "ASKED" }; bids.push(bid); } return Object.assign(bid, change); };
function answer(p, body) {
  const [, id, act] = p.match(/party-bids\/(\d+)\/([\w-]+)$/) || [], bid = bids.find(b => b.id === Number(id));
  if (p.endsWith("/ask")) body.locationIds.forEach(l => bidAt(l, { status: "ASKED", ourNote: body.note, replyBy: body.replyBy }));
  if (p.endsWith("/give")) bidAt(body.locationId, { status: "CHOSEN", agreedPrice: body.price });
  if (act === "price") Object.assign(bid, { status: "PRICED", price: body.price, operatorNote: body.note });
  if (act === "accept") { bid.status = "ACCEPTED"; bids.filter(b => b !== bid).forEach(b => { b.status = "CLOSED"; }); }
  if (act === "decline") bid.status = "DECLINED";
  if (act === "delivered") bid.status = "DELIVERED";
  if (act === "take-back") Object.assign(bid, { status: "CLOSED", reason: body.reason });
  if (act === "paid") Object.assign(bid, { paidAt: new Date().toISOString(), paidAmount: body.amount, paidReference: body.reference });
  if (p.endsWith("/estimate")) Object.assign(order, { status: "ESTIMATE_SENT", estimatedTotalAmount: body.estimatedAmount, estimatedTotalExpense: body.estimatedExpense, estimateExpiresAt: new Date(Date.now() + 1e8).toISOString() });
  return {};
}
const mine = () => bids.filter(b => b.locationId === 1).map(b => ({ ...b, eventType: order.eventType, eventDateTime: order.eventDateTime, numberOfPeople: order.numberOfPeople, venue: order.venue, specialNotes: order.specialNotes, dishes: order.menuItems.join(", "), cancelled: order.status === "CANCELLED", booked: order.status === "CONFIRMED", ...(["ACCEPTED", "DELIVERED"].includes(b.status) ? { customerName: "Asha", customerPhone: "9000000000" } : {}) }));
const extra = { from: "2026-12-01", products: [{ id: 1, name: "Bro Cookies", brand: "Bro & Bro", pack: "100 g", price: 105, sharePercent: 25, amount: 10, before: 8, changedAt: "2026-12-20T06:00:00Z", profit: 40, sold: 42, earned: 380 }, { id: 2, name: "Bro Cold Coffee with a Very Long Name", brand: null, pack: "200 ml", price: 60, sharePercent: 15, amount: 2.55, before: null, changedAt: "2026-12-20T06:00:00Z", profit: 17, sold: 0, earned: 0 }, { id: 3, name: "Bro Namkeen", price: 30, sharePercent: null, amount: null, profit: 9, sold: 0, earned: 0 }] };
async function open(role, width, path) {
  const touch = width < 800, boss = role === "SUPER_ADMIN", context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: boss ? 1 : 9, name: "Sample Person", role, isAdmin: !boss, isSuperUser: boss, locations: places, defaultLocation: places[0], phone: "+910000004670" };
  await context.addInitScript(({ profile, place }) => { localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify({ ...place, selectedByUser: true })); }, { profile, place: places[0] });
  await context.route("https://api.broandbro.in/**", route => {
    const request = route.request(), p = new URL(request.url()).pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" }, give = json => route.fulfill({ json, headers });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") { const body = request.postDataJSON(); sent.push([p, body]); return give(answer(p, body)); }
    const base = "/api/admin/party-bids";
    if (p === "/admin/party-orders" && !boss) return give([]);
    return give(p === "/auth/me" ? profile : p.startsWith("/api/locations") ? places : p === "/admin/party-orders" ? [order] : p === base ? bids : p === base + "/operators" ? operators : p === base + "/mine" ? mine() : p === base + "/waiting" ? { count: mine().filter(b => ["ASKED", "CHOSEN"].includes(b.status)).length }
      : p === "/api/admin/operator-extra-income" ? extra : p === "/menu/item-pricing" ? (boss ? { terms: { operatingModel: "OPERATOR_MANAGED" }, items: [] } : { operatorView: true, items: [] }) : p.startsWith("/api/analytics") || p.includes("dashboard") ? {} : []);
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message)); await page.goto(origin + path); return { page, context, problems };
}
const look = async (page, name) => { await page.waitForTimeout(350); assert.deepEqual(await page.evaluate(() => { const box = document.querySelector("[role=dialog]") || document.querySelector("main") || document.body; return { wide: document.documentElement.scrollWidth > innerWidth + 1, small: [...box.querySelectorAll("button, a")].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 43 && b.textContent.trim() !== "Close" && b.closest(".pq,.pr-dialog,.ex"); }).map(b => b.textContent.trim()), cut: [...box.querySelectorAll("button, strong, b, dd, dt")].filter(e => e.closest(".pq,.pr-dialog,.ex") && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline").map(e => e.textContent) }; }), { wide: false, small: [], cut: [] }, name); await page.screenshot({ path: `${out}/${name}.png` }); };
try {
  for (const width of [320, 390, 820, 1280]) {
    order = { id: 5, status: "NEW", locationId: 1, userName: "Asha", userPhone: "9000000000", eventType: "Engagement", eventDateTime: local, numberOfPeople: 50, venue: "Block B, clubhouse", specialNotes: "No onion for two guests", budgetAmount: 15000, menuItems: ["Veg Biryani", "Raita", "Coolers"], menuItemDetails: [] }; bids = []; sent = [];
    const team = await open("SUPER_ADMIN", width, "/admin/party-orders"), page = team.page, card = page.getByTestId("admin-party-order-card"), sheet = page.getByRole("dialog");
    await card.getByRole("button", { name: /Give to an operator/ }).click(); await sheet.getByRole("button", { name: "Ask for a price" }).click(); await sheet.getByText("Choose at least one operator.").waitFor();
    await sheet.getByRole("checkbox", { name: /Sample Kitchen/ }).click(); await sheet.getByRole("checkbox", { name: /Test Foods/ }).click(); await sheet.getByLabel(/^Note for the operator/).fill("Bring plates too"); await look(page, `${width}-1-ask`);
    await sheet.getByRole("button", { name: "Ask 2 operators" }).click(); await card.getByText("Waiting for prices").waitFor(); assert.deepEqual([sent[0][1].partyOrderId, sent[0][1].locationIds, sent[0][1].note], [5, [1, 2], "Bring plates too"]); assert.ok(Date.parse(sent[0][1].replyBy) > Date.now());
    // The operator sees the party, never the customer's budget or phone, and sends a price.
    const theirs = await open("ADMIN", width, "/admin/party-orders"), their = theirs.page, job = their.getByTestId("my-party"), ask = their.getByRole("dialog");
    await job.getByText("Bro & Bro: Bring plates too").waitFor(); assert.equal(await their.getByText(/15,000|Asha|9000000000|budget/i).count(), 0); if (width > 1000) await their.locator(".bb-nav-badge[aria-label='1 parties need you'], .bb-nav-badge").first().waitFor(); await look(their, `${width}-2-operator`);
    await job.getByRole("button", { name: "Send my price" }).click(); await ask.getByRole("button", { name: "Send my price" }).click(); await ask.getByText("Enter your price for the whole party.").waitFor(); await ask.getByLabel("For the whole party").fill("8000"); await ask.getByText("₹160").waitFor(); await ask.getByLabel(/included/).fill("Plates and delivery"); await look(their, `${width}-3-price`); await ask.getByRole("button", { name: "Send ₹8,000" }).click(); await ask.waitFor({ state: "hidden" }); await job.getByText("Price sent").first().waitFor(); assert.deepEqual(sent.at(-1), ["/api/admin/party-bids/51/price", { price: 8000, note: "Plates and delivery" }]);
    bidAt(2, { status: "PRICED", price: 8600 });
    // Lowest first, and what is left follows the price we type.
    await page.reload(); await card.getByText("Lowest ₹8,000").waitFor(); await look(page, `${width}-4-card`); await card.getByRole("button", { name: /Lowest/ }).click(); await sheet.getByRole("radio", { name: /Sample Kitchen.*₹8,000.*Lowest/ }).waitFor(); assert.equal(await sheet.getByRole("radio").first().getAttribute("aria-checked"), "true");
    const live = sheet.getByTestId("party-profit"); await live.getByText("Customer’s budget").waitFor(); await live.getByText("₹6,285.71").waitFor(); await sheet.getByLabel("Operator is paid, for the whole party").fill("7800"); await live.getByText("₹6,485.71").waitFor(); await look(page, `${width}-5-give`); await sheet.getByRole("button", { name: "Give it for ₹7,800" }).click(); await card.getByText("Has to accept ₹7,800").waitFor();
    // Theirs once they accept the price shown.
    await their.reload(); await job.getByText("You asked for ₹8,000.").waitFor(); await look(their, `${width}-6-offer`); await job.getByRole("button", { name: "Accept" }).click(); await ask.getByText(/deliver it on time/).waitFor(); await look(their, `${width}-7-accept`); await ask.getByRole("button", { name: "Yes, I’ll do it" }).click(); await job.getByText("You’re doing this").waitFor(); assert.deepEqual(sent.at(-1)[1], { price: 7800 }); await job.getByRole("link", { name: "Call Asha" }).waitFor(); await job.getByText(/Don’t buy ingredients yet/).waitFor(); assert.equal(await job.getByRole("button", { name: "Food delivered" }).count(), 0);
    // The operator's price is now the cost when we price the customer.
    await page.reload(); await card.getByText("Doing it for ₹7,800").waitFor(); await card.getByRole("button", { name: "Set the price" }).click(); const price = page.getByTestId("party-price"); await price.getByText("Sample Kitchen makes it for").waitFor(); assert.equal(await price.getByLabel("Making cost").count(), 0); await price.getByLabel("Selling price").fill("12600"); await price.getByText("₹4,200", { exact: true }).waitFor(); await look(page, `${width}-8-customer-price`); await price.getByRole("button", { name: "Send price" }).click(); await price.waitFor({ state: "hidden" }); assert.deepEqual([sent.at(-1)[1].estimatedAmount, sent.at(-1)[1].estimatedExpense], [12600, 7800]);
    order.status = "CONFIRMED"; await their.reload(); await job.getByRole("button", { name: "Food delivered" }).click(); await ask.getByRole("button", { name: "Yes, delivered" }).click(); await job.getByText("Bro & Bro pays you next.").waitFor();
    await page.reload(); await page.getByRole("button", { name: /Booked/ }).last().click(); await card.getByText("Says it’s delivered. Pay ₹7,800").click(); await sheet.getByRole("button", { name: "I paid the operator" }).click(); await sheet.getByRole("button", { name: "Record payment" }).click(); await sheet.getByText("Enter the bank reference").waitFor(); await sheet.getByLabel("Bank reference (UTR)").fill("UTR0001"); await look(page, `${width}-9-pay`); await sheet.getByRole("button", { name: "Record payment" }).click(); await card.getByText("Paid ₹7,800").waitFor();
    await their.reload(); await job.getByText(/Bank reference UTR0001/).waitFor(); await look(their, `${width}-10-paid`);
    // Taking a party back needs a reason, and it can go to someone else.
    bids = []; bidAt(2, { status: "ACCEPTED", agreedPrice: 8000 }); await page.reload(); await page.getByRole("button", { name: /Booked/ }).last().click(); await card.getByText("Doing it for ₹8,000").click(); await sheet.getByRole("button", { name: "Take it back" }).click(); await sheet.getByRole("button", { name: "Take it back" }).click(); await sheet.getByText("Tell the operator why.").first().waitFor(); await sheet.getByLabel("Why are you taking it back?").fill("The date moved"); await sheet.getByRole("button", { name: "Take it back" }).click(); await sheet.getByRole("button", { name: "Give the order", exact: true }).first().waitFor();
    // Extra income: every share and every change is shown.
    await their.goto(origin + "/admin/extra-income"); await their.getByRole("heading", { name: "You earned" }).waitFor(); await their.getByText("25% of the ₹40.00 profit.").waitFor(); await their.getByText(/It was ₹8.00/).waitFor(); await their.getByText("Not decided yet").waitFor(); await look(their, `${width}-11-extra`);
    await their.goto(origin + "/admin"); await their.getByText("Extra income this month").waitFor(); await their.getByText("₹380.00").waitFor(); await their.getByText("Extra income this month").scrollIntoViewIfNeeded(); await look(their, `${width}-12-dashboard`);
    assert.deepEqual([team.problems, theirs.problems], [[], []]); await team.context.close(); await theirs.context.close(); console.log("Party bids passed: " + width);
  }
} finally { await browser.close(); }
