import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// One party from the customer's first tap to the last payment, on both screens, against a small stand-in for the server. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const place = { id: 1, name: "Meenakshi Towers", active: true };
const browser = await chromium.launch({ headless: true });
let orders = [], sent = [], menus = [], phones = [];
function answer(method, p, body) {
  if (p === "/api/admin/party-phones") { phones = body.phones; return { phones }; }
  const [, id, act] = p.match(/^\/(?:admin\/party-orders|party-order)\/(\d+)\/([\w-]+)$/) || [], order = orders.find(o => o.id === Number(id));
  if (p === "/party-order/create") { orders.push({ id: orders.length + 1, status: "NEW", locationId: body.locationId, userName: "Asha", userPhone: "9000000000", eventType: body.eventType, eventDateTime: body.eventDateTime, numberOfPeople: body.numberOfPeople, venue: body.venue, specialNotes: body.specialNotes, menuItems: body.menuItems, menuItemDetails: body.menuItems.map((itemName, i) => ({ id: i + 1, itemName })) }); return orders.at(-1); }
  if (!order) return null;
  if (act === "estimate") { const total = body.estimatedAmount ?? body.menuItems.reduce((sum, m) => sum + m.quotedPrice, 0) * order.numberOfPeople; Object.assign(order, { status: "ESTIMATE_SENT", estimatedTotalAmount: total, estimateNote: body.estimateNote, estimateExpiresAt: new Date(Date.now() + body.estimateExpiryHours * 36e5).toISOString() }); }
  if (act === "accept-estimate") Object.assign(order, { status: "ADVANCE_PENDING", advanceRequiredAmount: order.estimatedTotalAmount * 0.3 });
  if (act === "pay-advance") order.advanceClaimedAt = new Date().toISOString();
  if (act === "pay-balance") order.balanceClaimedAt = new Date().toISOString();
  if (act === "payment" && !body.received) order.advanceClaimedAt = null;
  if (act === "payment" && body.received) Object.assign(order, order.status === "DELIVERED" ? { status: "COMPLETED", balancePaid: true, balancePaidAmount: order.balanceAmount } : { status: "CONFIRMED", advancePaid: true, advancePaidAmount: order.advanceRequiredAmount });
  if (act === "deliver") Object.assign(order, { status: "DELIVERED", balanceAmount: order.estimatedTotalAmount - order.advancePaidAmount });
  if (act === "callback-request") order.callbackRequested = true;
  if (act === "called") order.callbackRequested = false;
  if (act === "status") order.status = body.status;
  if (act === "cancel") order.status = "CANCELLED";
  return order;
}
async function open(role, width, path) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const boss = role === "SUPER_ADMIN", profile = { id: boss ? 1 : 9, name: boss ? "Boss" : "Asha", role, isAdmin: false, isSuperUser: boss, locations: [place], defaultLocation: place, phone: "+910000004670", customerCompany: { id: 1, name: "Sample Company", active: true } };
  await context.addInitScript(({ profile, place }) => { localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify({ ...place, selectedByUser: true })); }, { profile, place });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), p = new URL(request.url()).pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    let json;
    if (method !== "GET") { const body = request.postDataJSON(); sent.push([p, body]); json = answer(method, p, body) || {}; }
    else json = p === "/auth/me" ? profile : p === "/party-order/phones" ? { phones } : p === "/api/admin/wall/menus" ? { menus, reward: 0 } : p.startsWith("/api/locations") ? [place] : ["/party-order/my-orders", "/admin/party-orders"].includes(p) ? orders : p === "/api/wall/party-menus" ? { menus, reward: 0 } : p.endsWith("/eligibility") ? { eligible: true, invitationSeen: true } : p === "/wallet/balance" ? { balance: 0 } : [];
    return route.fulfill({ json, headers });
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message)); await page.goto(origin + path);
  return { page, context, problems };
}
const shot = async (page, name, full = true) => { await page.evaluate(() => Promise.all([...document.images].filter(i => i.loading !== "lazy").map(i => i.decode().catch(() => {})))); await page.screenshot({ path: `${out}/${name}.png`, fullPage: full, animations: "disabled" }); };
const fits = async (root, name) => { const found = await root.evaluate(el => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, small: [...el.querySelectorAll("button, a, summary")].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43 || r.width < 30); }).map(b => [b.textContent.trim() || b.ariaLabel, Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]), cut: [...el.querySelectorAll("h1,h2,h3,button,strong,label")].filter(e => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== "ellipsis" && getComputedStyle(e).display !== "inline" && !e.matches(".pl-dishes button, .sr-only")).map(e => e.textContent) })); assert.deepEqual(found, { wide: false, small: [], cut: [] }, name); };
const yes = (page, name) => page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
try {
  for (const width of [320, 390, 1280]) {
    orders = []; sent = []; phones = ["9247583407"];
    const customer = await open("CUSTOMER", width, "/new-party-order"), plan = customer.page.getByTestId("party-planner"), next = name => plan.getByRole("button", { name, exact: true }).click();
    // Five questions. Nothing moves on while one is unanswered.
    await plan.getByRole("heading", { name: "What are we celebrating?" }).waitFor(); await fits(plan, "kind"); await shot(customer.page, `${width}-plan-1`); await plan.getByRole("button", { name: "Engagement" }).click(); assert.equal(await plan.getAttribute("data-event"), "engagement"); await next("Start planning");
    const guests = plan.getByRole("textbox", { name: "Number of guests" }); await guests.fill("8"); await next("They’re all invited"); await plan.getByText("Parties start at 10 guests.").waitFor(); await guests.fill("50"); await plan.getByText("A full house").waitFor(); await fits(plan, "guests"); await shot(customer.page, `${width}-plan-2`); await next("They’re all invited");
    await plan.getByRole("heading", { name: "Fill the table" }).waitFor(); await next("That looks delicious"); await plan.getByText("Pick at least one dish.").waitFor(); for (const dish of ["Veg Biryani", "Raita", "Coolers"]) await plan.getByRole("button", { name: dish, exact: true }).click(); await plan.getByLabel("Something else").fill("Pani Puri"); await plan.getByRole("button", { name: "Add", exact: true }).click();
    assert.equal(await plan.locator(".pl-dish").count(), 4, "Each dish lands on the table"); await fits(plan, "dishes"); await shot(customer.page, `${width}-plan-3`); await next("That looks delicious");
    await plan.getByRole("heading", { name: "Save the date" }).waitFor(); await next("Lock the date"); await plan.getByText("Pick a day and a time.").waitFor(); await plan.getByRole("button", { name: "Later month" }).click(); await plan.locator(".pl-days button").nth(13).click(); await plan.getByRole("button", { name: /Lunch/ }).click(); assert.equal(await plan.locator(".pl-stage").getAttribute("data-sky"), "day"); await plan.getByRole("button", { name: /Dinner/ }).click(); assert.equal(await plan.locator(".pl-stage").getAttribute("data-sky"), "night"); await fits(plan, "date"); await shot(customer.page, `${width}-plan-4`); await next("Lock the date");
    // The phone's own back button goes one question back and keeps the answers.
    await plan.getByRole("heading", { name: "Here’s your party" }).waitFor(); await customer.page.goBack(); await plan.getByRole("heading", { name: /Save the date:/ }).waitFor(); await next("Lock the date");
    await plan.getByLabel("Where shall we bring the food?").fill("Block B, clubhouse"); await plan.getByLabel("Anything we should know?").fill("No onion for two guests"); await fits(plan, "review"); await shot(customer.page, `${width}-plan-5`); await next("Send my party"); await plan.getByRole("heading", { name: "Party sent!" }).waitFor(); await fits(plan, "sent"); await shot(customer.page, `${width}-plan-6`);
    const made = sent.find(([p]) => p === "/party-order/create")[1]; assert.match(made.eventDateTime, /T19:00:00$/); assert.deepEqual([made.locationId, made.numberOfPeople, made.eventType, made.menuItems, made.venue], [1, 50, "Engagement", ["Veg Biryani", "Raita", "Coolers", "Pani Puri"], "Block B, clubhouse"]);
    await plan.getByRole("link", { name: "See my party" }).click(); const card = customer.page.getByTestId("customer-party-order-card"); await card.getByText("days to go").waitFor(); await card.getByText("4 dishes for 50").waitFor(); await fits(card, "card"); await shot(customer.page, `${width}-card-asked`);

    // The team sees it, with a badge in the menu, and prices it dish by dish.
    const team = await open("SUPER_ADMIN", width, "/admin/party-orders"), page = team.page, job = page.getByTestId("admin-party-order-card"); await job.getByText("“No onion for two guests”").waitFor(); if (width > 1000) await page.locator(".bb-nav-badge[aria-label='1 parties need you']").waitFor();
    await job.getByRole("button", { name: "Set the price" }).click(); const price = page.getByTestId("party-price"); await price.getByRole("button", { name: "Send price" }).click(); await price.getByText("Enter a price for Veg Biryani.").waitFor();
    for (const [dish, ask, cost] of [["Veg Biryani", "180", "120"], ["Raita", "20", "10"], ["Coolers", "30", "15"], ["Pani Puri", "20", ""]]) { await price.getByLabel(`Price of ${dish}`).fill(ask); await price.getByLabel(`Cost of ${dish}`).fill(cost); }
    await price.getByRole("button", { name: "Send price" }).click(); await price.getByText(/Enter what Pani Puri costs you/).waitFor(); assert.equal(sent.filter(([p]) => p.endsWith("/estimate")).length, 0, "No dish is dropped quietly"); await price.getByLabel("Cost of Pani Puri").fill("5"); await price.getByText("₹12,500").waitFor(); await price.getByText("Profit ₹5,000").waitFor(); await fits(price, "price"); await shot(page, `${width}-team-price`, false); await price.getByRole("button", { name: "Send price" }).click(); await price.waitFor({ state: "hidden" });
    // A price can still be changed while the customer thinks about it.
    await page.getByRole("button", { name: /With customer/ }).click(); await job.getByRole("button", { name: "Change price" }).click(); await price.getByRole("button", { name: "One price" }).click(); await price.getByLabel("Price for the whole party").fill("12000"); await price.getByRole("button", { name: "Send price" }).click(); await price.waitFor({ state: "hidden" }); assert.deepEqual(sent.at(-1)[1], { estimatedAmount: 12000, currency: "INR", estimateExpiryHours: 48 });

    await customer.page.reload(); await card.getByText("₹3,600 books your date").waitFor(); await card.getByText(/We hold this price for/).waitFor(); await fits(card, "priced"); await shot(customer.page, `${width}-card-priced`); await card.getByRole("button", { name: "Yes, book it" }).click(); await yes(customer.page, "Yes, book it");
    await card.getByRole("button", { name: "I paid the ₹3,600 advance" }).click(); await yes(customer.page, "Yes, I paid"); await card.getByText("We’re checking your payment").waitFor(); assert.equal(orders[0].status, "ADVANCE_PENDING", "The customer's word books nothing"); await shot(customer.page, `${width}-card-checking`);
    // The money isn't there yet, then it is.
    await page.reload(); await page.getByRole("button", { name: /Check payment/ }).click(); await job.getByText(/Did it arrive/).waitFor(); await fits(page.getByTestId("admin-party-orders"), "check"); await shot(page, `${width}-team-check`); await job.getByRole("button", { name: "Not yet" }).click(); await page.getByRole("button", { name: /Check payment/ }).waitFor({ state: "detached" });
    await customer.page.reload(); await card.getByRole("button", { name: /I paid/ }).click(); await yes(customer.page, "Yes, I paid"); await card.getByText("We’re checking your payment").waitFor(); await page.reload(); await page.getByRole("button", { name: /Check payment/ }).click(); await job.getByRole("button", { name: "Yes, received" }).click(); await yes(page, "Yes, received");
    await page.getByRole("button", { name: /Booked/ }).click(); await job.getByRole("button", { name: "Food delivered" }).click(); await page.getByRole("alertdialog").getByText(/The party is on/).waitFor(); await customer.page.reload(); await card.getByText("It’s booked. See you there!").waitFor(); await shot(customer.page, `${width}-card-booked`); await yes(page, "Yes, delivered");
    await customer.page.waitForTimeout(300); await customer.page.reload(); await card.getByRole("button", { name: "I paid the ₹8,400 balance" }).click(); await yes(customer.page, "Yes, I paid"); await card.getByText("We’re checking your payment").waitFor(); await page.reload(); await page.getByRole("button", { name: /Check payment/ }).click(); await job.getByRole("button", { name: "Yes, received" }).click(); await yes(page, "Yes, received"); for (let i = 0; i < 40 && orders[0].status !== "COMPLETED"; i++) await page.waitForTimeout(50);
    await customer.page.reload(); await customer.page.getByRole("heading", { name: "Parties past" }).waitFor(); await card.getByText(/50 fed/).waitFor(); await card.getByRole("button", { name: "Get on the wall" }).waitFor(); await fits(card, "past"); await shot(customer.page, `${width}-card-past`); assert.equal(orders[0].balancePaidAmount, 8400);

    // An old price leads somewhere, a call back can be ticked off, and a date can be turned down.
    orders.push({ ...orders[0], id: 2, status: "ESTIMATE_SENT", estimateExpiresAt: new Date(Date.now() - 1e6).toISOString(), eventType: "Baby Shower", advanceClaimedAt: null, advancePaidAmount: null });
    await customer.page.reload(); const old = card.filter({ hasText: "Baby shower" });
    // The super admin adds a second number, and the customer can then call either one.
    assert.equal(await old.getByRole("link", { name: "Call us" }).getAttribute("href"), "tel:+919247583407"); await fits(old, "one number");
    const office = await open("SUPER_ADMIN", width, "/admin/party-menus"), form = office.page.locator(".pa-phones"), save = form.getByRole("button", { name: "Save" }); await form.getByLabel("First number").waitFor(); assert.equal(await form.getByLabel("First number").inputValue(), "92475 83407"); assert(await save.isDisabled());
    await form.getByLabel("Second number (optional)").fill("90000"); assert(await save.isDisabled(), "Half a number is not saved"); await form.getByLabel("Second number (optional)").fill("+91 90000 22222"); await fits(form, "phones"); await shot(office.page, `${width}-phones`); await save.click(); await office.page.getByText("Saved.").waitFor(); assert.deepEqual(sent.at(-1), ["/api/admin/party-phones", { phones: ["9247583407", "9000022222"] }]); await form.getByLabel("Second number (optional)").and(office.page.locator("[value='90000 22222']")).waitFor(); assert.deepEqual(office.problems, []); await office.context.close();
    await customer.page.reload(); await old.getByRole("link", { name: "Call us on 92475 83407" }).waitFor(); assert.equal(await old.getByRole("link", { name: "Call us on 90000 22222" }).getAttribute("href"), "tel:+919000022222"); await fits(old, "two numbers"); assert(await old.evaluate(el => { const edge = el.getBoundingClientRect(); return [...el.querySelectorAll(".cl-calls a")].every(a => { const r = a.getBoundingClientRect(); return r.right <= edge.right - 10 && a.scrollWidth <= a.clientWidth; }); }), "Both numbers fit inside the card"); await old.screenshot({ path: `${out}/${width}-two-numbers.png` });
    await old.getByRole("button", { name: "Ask for a new price" }).click(); await old.getByText("We’ll call you with a new price").waitFor(); await page.reload(); await job.getByText("The price ran out").waitFor(); await job.getByRole("button", { name: "I called" }).click(); await job.getByText("Asked you to call").waitFor({ state: "detached" }); await job.getByRole("button", { name: "Send a new price" }).waitFor();
    await job.getByRole("button", { name: "Can’t do it" }).click(); await yes(page, "Cancel party"); await page.getByText("No requests waiting for a price").or(job.getByText("Cancelled", { exact: true })).or(job.getByText("All done")).first().waitFor(); assert.equal(orders[1].status, "CANCELLED"); await customer.page.reload(); await old.getByText(/This party was cancelled/).waitFor();
    assert.deepEqual([customer.problems, team.problems], [[], []]); await customer.context.close(); await team.context.close(); console.log("Party flow passed: " + width);
  }
} finally { await browser.close(); }
