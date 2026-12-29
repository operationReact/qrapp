// An operator's menu: uploaded with cost and profit, checked by Bro & Bro, emailed and put live. No real API is called; every name is made up.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "menu-reviews"; await mkdir(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS" };
const location = { id: 1, name: "Sample Tech Park", active: true }, terms = { operatingModel: "OPERATOR_MANAGED", operatorName: "Sample Kitchen", platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18, defaultGstRate: 5 };
const dish = (id, category, name, cost, profitPercent, priceNow = null) => ({ id, category, name, cost, profitPercent, suggestedCost: null, suggestedProfitPercent: null, sellingPrice: null, note: null, gstRate: 5, priceNow });
const rows = [["Veg Biryani", "Rice", 50, 50, 100], ["Masala Chai", "Drinks", 10, 60, 20]].map(([name, categoryName, cost, profitPercent, price], n) => ({ rowNumber: n + 1, name, categoryName, cost, profitPercent, price, status: "ROW_OK", errors: [] }));
const browser = await chromium.launch();
async function look(page, name) { await page.waitForTimeout(350); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png` }); }
async function open(role, width, height, path) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block", hasTouch: width < 900, isMobile: width < 700 }), sent = [];
  const state = { status: "WAITING", refuseEmail: true, menus: [], items: [dish(1, "Rice", "Veg Biryani", 50, 50, 89), dish(2, "Rice", "Paneer Fried Rice with Schezwan Sauce", 60, 80), dish(3, "Rice", "Curd Rice", 20, 40, 39), dish(4, "Drinks", "Masala Chai", 10, 60), dish(5, "Drinks", "Fresh Lime Soda", 12.5, 100), dish(6, "Snacks", "Samosa (2 pieces)", 14, 50), dish(7, "Snacks", "Veg Puff", 13, 40)] };
  const user = { id: 1, name: "Sample Person", role, locations: [location], defaultLocation: location };
  await context.addInitScript(([user, location]) => { localStorage.setItem("user", JSON.stringify({ ...user, info: user, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(location)); }, [user, location]);
  await context.route("https://api.broandbro.in/**", route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method(), give = (json, status = 200) => route.fulfill({ json, status, headers });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/auth/me") return give(user);
    if (path.startsWith("/api/locations")) return give([location]);
    if (path === "/admin/menu/bulk-upload/validate") return give({ totalRows: 2, validRows: 2, invalidRows: 0, reviewOnly: role !== "SUPER_ADMIN", rows: rows.map(row => role === "SUPER_ADMIN" ? row : { ...row, price: null }) });
    const rest = path.split("/admin/menu/reviews")[1];
    if (rest === undefined) return give([]);
    if (method !== "GET") sent.push([method, rest, request.postDataJSON()]);
    if (rest === "/sent") return give(state.menus);
    if (method === "POST" && !rest) { state.menus.unshift({ id: 9, fileName: "menu.xlsx", status: "WAITING", createdAt: "2026-12-29T06:00:00Z", items: 2 }); return give({ id: 9, items: 2 }); }
    if (!rest) return give([{ id: 9, locationId: 1, locationName: location.name, fileName: "menu.xlsx", status: state.status, createdAt: "2026-12-29T06:00:00Z", items: 7, changes: state.items.filter(i => i.suggestedProfitPercent || i.note).length }, { id: 8, locationName: "Sample Heights", status: "SENT", createdAt: "2026-12-27T06:00:00Z", items: 24, changes: 5 }, { id: 7, locationName: "Sample Towers", status: "LIVE", createdAt: "2026-12-20T06:00:00Z", items: 31, changes: 0 }, { id: 6, locationName: "Sample Square", status: "CLOSED", createdAt: "2026-12-18T06:00:00Z", items: 1, changes: 0 }]);
    if (method === "GET") return give({ id: 9, status: state.status, locationId: 1, locationName: location.name, fileName: "menu.xlsx", createdAt: "2026-12-29T06:00:00Z", sentAt: "2026-12-29T08:00:00Z", email: "cook@example.invalid", terms, items: state.items });
    if (method === "PUT") { const item = state.items.find(({ id }) => rest.endsWith(`/items/${id}`)), body = request.postDataJSON(); Object.assign(item, { suggestedCost: body.cost === item.cost ? null : body.cost, suggestedProfitPercent: body.profitPercent === item.profitPercent ? null : body.profitPercent, sellingPrice: body.sellingPrice, note: body.note }); return give({}); }
    if (rest.endsWith("/email")) { if (state.refuseEmail) { state.refuseEmail = false; return give({ message: "The email service refused this. Check the address and try again." }, 503); } state.status = "SENT"; return give({ status: "SENT" }); }
    if (rest.endsWith("/live")) { state.status = "LIVE"; return give({ insertedCount: 5, updatedCount: 2 }); }
    return give({});
  });
  const page = await context.newPage(); page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
  await page.goto(origin + path); return { page, context, sent, state };
}
const file = { name: "menu.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK") };
try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1100], [1280, 800]]) {
    // The operator sends cost and profit, and never sees a selling price or a way to skip the check.
    const theirs = await open("ADMIN", width, height, "/admin/menu-bulk-upload"), up = theirs.page;
    await up.locator("input[type=file]").setInputFiles(file); await up.getByRole("button", { name: "Validate File" }).click(); await up.getByText("Cost + profit").waitFor();
    assert.equal(await up.getByRole("columnheader", { name: "Selling price" }).count(), 0); assert.equal(await up.getByRole("button", { name: "Put on menu" }).count(), 0); await up.getByRole("cell", { name: "₹75" }).waitFor(); await look(up, `${width}-1-operator`);
    await up.getByRole("button", { name: "Send to Bro & Bro" }).click(); await up.getByRole("heading", { name: "Sent to Bro & Bro" }).waitFor(); assert.equal(theirs.sent[0][2].rows.length, 2); await look(up, `${width}-2-operator-sent`);
    await up.reload(); await up.getByText("Waiting for Bro & Bro to check").waitFor(); await look(up, `${width}-3-operator-status`); await theirs.context.close();
    // Bro & Bro uploads one too: prices show, and checking opens the review.
    const ours = await open("SUPER_ADMIN", width, height, "/admin/menu-bulk-upload"), { page, sent, state } = ours;
    await page.locator("input[type=file]").setInputFiles(file); await page.getByRole("button", { name: "Validate File" }).click(); await page.getByRole("cell", { name: "₹100" }).waitFor(); await page.getByRole("button", { name: "Put on menu" }).waitFor(); await look(page, `${width}-4-ours`);
    await page.getByRole("button", { name: "Check prices" }).click(); await page.getByRole("heading", { name: location.name }).waitFor(); await page.getByRole("button", { name: "All menus" }).click();
    await page.getByRole("link", { name: /Sample Heights/ }).waitFor(); await look(page, `${width}-5-list`); await page.getByRole("link", { name: /Sample Tech Park/ }).click();
    const row = name => page.getByRole("button", { name }); await row(/Veg Biryani.*₹100.*now ₹89/).waitFor(); await page.getByRole("button", { name: "No changes", exact: true }).waitFor(); await look(page, `${width}-6-review`);
    // Suggest a lower profit: the price follows, still ending in 0, 5 or 9.
    await row(/Veg Biryani/).click(); const panel = page.getByTestId("item-pricing"), pick = name => panel.getByRole("group", { name: "Number to change" }).getByRole("button", { name }).click();
    await pick("Operator profit"); await panel.getByRole("textbox", { name: "Operator profit" }).fill("40"); await panel.getByRole("button", { name: /Selling price ₹95/ }).waitFor(); await page.getByRole("button", { name: "Use theirs" }).waitFor(); await panel.getByRole("textbox", { name: "Operator profit" }).blur(); await look(page, `${width}-7-item`);
    await page.getByLabel(/^Note for the operator/).fill("Other counters sell this for less"); await page.getByRole("button", { name: "Save", exact: true }).click(); await row(/Veg Biryani.*₹95/).waitFor();
    assert.deepEqual(sent.at(-1), ["PUT", "/9/items/1", { cost: 50, profitPercent: 40, sellingPrice: null, note: "Other counters sell this for less" }]);
    // A price below cost is explained, not saved.
    await row(/Paneer/).click(); await pick("Selling price"); await panel.getByRole("textbox", { name: "Selling price" }).fill("60"); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("The operator loses money at this price.").waitFor(); await panel.getByRole("textbox", { name: "Selling price" }).fill("130"); await page.getByRole("button", { name: "Save", exact: true }).click(); await row(/Paneer.*₹130/).waitFor(); assert.equal(sent.at(-1)[2].sellingPrice, 130);
    await page.getByRole("button", { name: /^Changed/ }).click(); assert.equal(await page.locator(".mr-group li").count(), 2); await look(page, `${width}-8-changed`);
    // The email shows what will be read, and a refusal keeps everything in place.
    await page.getByRole("button", { name: "Email 2 changes" }).click(); assert.equal(await page.getByLabel("Operator's email").inputValue(), "cook@example.invalid"); await look(page, `${width}-9-email`);
    await page.getByRole("button", { name: "Send email" }).click(); await page.getByText("The email service refused this.").waitFor(); await page.getByRole("button", { name: "Send email" }).click(); await page.locator(".mr-status").getByText("Changes sent").waitFor(); assert.deepEqual(sent.at(-1)[2], { recipient: "cook@example.invalid" });
    await page.getByRole("button", { name: "Put on menu" }).click(); await page.getByText("2 items use your numbers").waitFor(); assert.equal(state.status, "SENT", "Asks first"); await look(page, `${width}-10-live`);
    await page.getByRole("dialog").getByRole("button", { name: "Put on menu" }).click(); await page.locator(".mr-status").getByText("On the menu").waitFor(); assert.equal(await page.locator(".mr-dock").count(), 0); assert.equal(await row(/Veg Biryani/).count(), 0, "A finished review can't be changed"); await ours.context.close();
    console.log("Menu price review passed: " + width);
  }
  const closed = await open("ADMIN", 390, 844, "/admin/menu-reviews"); await closed.page.waitForTimeout(1500); assert.equal(await closed.page.getByText("Sample Heights").count(), 0, "Operators can't open the review"); await closed.context.close();
} finally { await browser.close(); }
