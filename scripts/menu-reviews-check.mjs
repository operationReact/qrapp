// An operator sends items; Bro & Bro asks, approves or rejects each one in the app. No real API is called; every name is made up.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "menu-reviews"; await mkdir(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
const location = { id: 1, name: "Sample Tech Park", active: true }, terms = { operatingModel: "OPERATOR_MANAGED", operatorName: "Sample Kitchen", platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18, defaultGstRate: 5 };
const at = "2026-12-28T06:00:00Z", said = (fromOperator, body, cost = null, profitPercent = null) => ({ fromOperator, body, cost, profitPercent, at });
const dish = (id, category, name, cost, profitPercent, status = "WAITING", more = {}) => ({ id, reviewId: 9, category, name, cost, profitPercent, status, suggestedCost: null, suggestedProfitPercent: null, sellingPrice: null, description: null, isVeg: "YES", gstRate: 5, priceNow: null, messages: [], ...more });
const menuItem = { id: 101, name: "Veg Biryani", price: 100, estimatedCost: 50, available: true, isVeg: true, category: { id: 1, name: "Rice" }, orderingAvailability: "REGULAR_ONLY", productType: "PREPARED_FOOD" };
const rows = [["Veg Biryani", "Rice", 50, 50, 100], ["Masala Chai", "Drinks", 10, 60, 20]].map(([name, categoryName, cost, profitPercent, price], n) => ({ rowNumber: n + 1, name, categoryName, cost, profitPercent, price, status: "ROW_OK", errors: [] }));
const browser = await chromium.launch();
async function look(page, name) { await page.waitForTimeout(350); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png` }); }
async function open(role, width, height, path, state) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block", hasTouch: width < 900, isMobile: width < 700 }), sent = [], ours = role === "SUPER_ADMIN";
  const user = { id: 1, name: "Sample Person", role, isAdmin: !ours, locations: state.places || [location], defaultLocation: location };
  await context.addInitScript(([user, location]) => { localStorage.setItem("user", JSON.stringify({ ...user, info: user, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(location)); }, [user, location]);
  await context.route("https://api.broandbro.in/**", route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method(), give = (json, status = 200) => route.fulfill({ json, status, headers });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/auth/me") return give(user);
    if (path.startsWith("/api/locations")) return give(state.places || [location]);
    if (path === "/menu") return give(state.empty ? [] : ours ? [menuItem] : [{ ...menuItem, price: 137 }, { ...menuItem, id: 102, name: "Lime Juice", price: 1137, estimatedCost: null, category: { id: 2, name: "Drinks" } }]);
    if (path === "/categories") return give([{ id: 1, name: "Rice" }, { id: 2, name: "Drinks" }]);
    if (path === "/menu/item-pricing") return give(ours ? { terms, items: [{ id: 101, gstRate: 5, targetProfitPercent: 50, operatorCredit: 75 }] } : { operatorView: !state.own, items: [{ id: 101, targetProfitPercent: 50, operatorCredit: state.own ? null : 75 }, { id: 102, targetProfitPercent: null, operatorCredit: null }] });
    if (path === "/admin/menu/bulk-upload/validate" && state.badSheet) { state.badSheet = false; return give({ totalRows: 2, validRows: 1, invalidRows: 1, reviewOnly: !ours, rows: [{ ...rows[0], price: null }, { ...rows[1], cost: null, price: null, status: "ROW_ERROR", errors: [{ rowNumber: 2, column: "Cost", message: "Enter what it costs to make." }] }] }); }
    if (path === "/admin/menu/bulk-upload/validate") return give({ totalRows: 2, validRows: 2, invalidRows: 0, reviewOnly: !ours, rows: rows.map(row => ours ? row : { ...row, price: null }) });
    const rest = path.split("/admin/menu/reviews")[1], body = method === "GET" ? null : request.postDataJSON();
    if (rest === undefined) return give(path.startsWith("/api/analytics") || path.includes("dashboard") ? {} : []);
    if (method !== "GET") sent.push([rest, body]);
    const item = state.items.find(({ id }) => rest.includes(`/items/${id}/`)), count = status => state.items.filter(row => row.status === status).length;
    if (method === "POST" && !rest) return give({ id: 9, items: body.rows.length, alreadyApproved: body.rows.length === 2 ? 1 : 0 });
    if (rest === "/waiting") return give({ count: count(ours ? "WAITING" : "ASKED") });
    if (rest === "/mine") return give(state.items.map(({ priceNow, ...item }) => { for (const key of ["sellingPrice", "gstRate"]) delete item[key]; return { ...item, onMenu: priceNow != null }; }));
    if (!rest) return give([{ id: 9, locationId: 1, locationName: location.name, createdAt: at, items: state.items.length, waiting: count("WAITING"), asked: count("ASKED"), approved: count("APPROVED"), rejected: count("REJECTED") }, { id: 8, locationId: 2, locationName: "Sample Heights", createdAt: at, items: 24, waiting: 0, asked: 3, approved: 21, rejected: 0 }, { id: 7, locationId: 3, locationName: "Sample Towers", createdAt: at, items: 31, waiting: 0, asked: 0, approved: 31, rejected: 0 }]);
    if (method === "GET") return give({ id: 9, locationId: 1, locationName: location.name, createdAt: at, terms, items: state.items });
    if (rest.endsWith("/ask")) Object.assign(item, { status: "ASKED", suggestedCost: body.cost ?? null, suggestedProfitPercent: body.profitPercent ?? null, messages: [...item.messages, said(false, body.message, body.cost ?? null, body.profitPercent ?? null)] });
    if (rest.endsWith("/reject")) Object.assign(item, { status: "REJECTED", messages: [...item.messages, said(false, body.message)] });
    if (rest.endsWith("/reply")) Object.assign(item, { status: "WAITING", cost: body.cost, profitPercent: body.profitPercent, suggestedCost: null, suggestedProfitPercent: null, messages: [...item.messages, said(true, body.message ?? null, body.cost, body.profitPercent)] });
    if (rest.endsWith("/approve")) { if (state.refuse) { state.refuse = false; return give({ message: "One of these items couldn't be put on the menu. Nothing was approved." }, 409); } for (const { id, sellingPrice } of body.items) Object.assign(state.items.find(row => row.id === id), { status: "APPROVED", sellingPrice, priceNow: sellingPrice ?? 100 }); }
    return give({});
  });
  const page = await context.newPage(); page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
  await page.goto(origin + path); return { page, context, sent };
}
const file = { name: "menu.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK") };
const noPrice = async page => assert.equal(await page.getByText(/₹1?,?137|selling price/i).count(), 0, "Only a super admin sees a selling price");
const noFees = async page => assert.equal(await page.getByText(/platform fee|revenue share|gateway|GST/i).count(), 0, "An operator never sees our charges");
try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1100], [1280, 800]]) {
    const state = { refuse: true, items: [dish(1, "Rice", "Veg Biryani", 50, 50), dish(2, "Rice", "Paneer Fried Rice with Schezwan Sauce", 60, 80), dish(3, "Rice", "Curd Rice", 20, 40, "APPROVED", { priceNow: 39 }), dish(4, "Drinks", "Masala Chai", 10, 160), dish(5, "Drinks", "Fresh Lime Soda", 12.5, 100), dish(6, "Snacks", "Samosa (2 pieces)", 14, 50, "ASKED", { messages: [said(false, "What size is each one?")] }), dish(7, "Snacks", "Veg Puff", 13, 40, "REJECTED", { messages: [said(false, "We already sell this.")] })] };
    // The operator uploads: cost, profit and what they receive. No selling price, and no way to skip the approval.
    // A new operator: nothing on the menu, so the page is only the two ways to add items, and where the sent ones are.
    const fresh = await open("ADMIN", width, height, "/admin/menu", { empty: true, badSheet: true, items: [] }), first = fresh.page;
    await first.getByRole("heading", { name: "Build your menu" }).waitFor(); assert.equal(await first.getByLabel("Search menu items").count(), 0); await look(first, `${width}-0-empty`);
    await first.getByRole("button", { name: /Add item/ }).click(); await first.getByRole("dialog").getByRole("heading", { name: "Add an item" }).waitFor(); await first.getByLabel("Item name").fill("Lemon Rice"); await first.getByRole("combobox", { name: "Category" }).fill("Rice"); await first.getByLabel("Cost to make (₹)").fill("30"); await first.getByLabel("Profit you expect (% of cost)").fill("50"); await first.getByRole("button", { name: "Send for approval" }).click(); await first.getByRole("dialog").waitFor({ state: "hidden" }); assert.equal(fresh.sent.at(-1)[1].rows[0].name, "Lemon Rice");
    await first.getByRole("link", { name: /Upload Excel/ }).click(); await first.getByRole("heading", { name: "Upload your whole menu" }).waitFor(); await look(first, `${width}-0-upload`);
    await first.locator("input[type=file]").setInputFiles({ ...file, name: "menu.pdf" }); await first.getByText("Choose an Excel file.").waitFor();
    await first.locator("input[type=file]").setInputFiles(file); await first.getByRole("heading", { name: "Fix 1 row first" }).waitFor(); await first.getByText("Cost: Enter what it costs to make.").waitFor(); assert.equal(await first.getByText("Veg Biryani").count(), 0); assert.equal(await first.getByRole("button", { name: "Send to Bro & Bro" }).count(), 0); await look(first, `${width}-0-fix`);
    await first.locator("input[type=file]").setInputFiles(file); await first.getByRole("heading", { name: "2 items ready" }).waitFor(); await fresh.context.close();
    const upload = await open("ADMIN", width, height, "/admin/menu-bulk-upload", state), up = upload.page;
    await up.locator("input[type=file]").setInputFiles(file); await up.getByText("you receive").first().waitFor();
    assert.equal(await up.getByRole("button", { name: "Put on menu" }).count(), 0); await up.getByText("₹75", { exact: true }).waitFor(); await up.getByText("₹50 cost + ₹25 profit (50% of cost)").waitFor(); await up.getByText("after all deductions. It’s credited to you for each one sold").waitFor(); await noPrice(up); await look(up, `${width}-1-upload`);
    await up.getByRole("button", { name: "Send to Bro & Bro" }).click(); await up.getByRole("heading", { name: "Sent to Bro & Bro" }).waitFor(); await up.getByText("1 already approved with the same numbers").waitFor(); await look(up, `${width}-2-sent`);
    await up.getByRole("link", { name: "See your items" }).click(); await up.getByRole("heading", { name: "Menu approvals" }).waitFor(); await upload.context.close();

    // Bro & Bro: the list, then one item. A price of our own needs no agreement; other numbers do.
    const ours = await open("SUPER_ADMIN", width, height, "/admin/menu-reviews", state), { page, sent } = ours, row = name => page.getByRole("button", { name });
    await page.getByText("4 items to decide").waitFor(); await look(page, `${width}-3-list`); await page.getByRole("link", { name: /Sample Tech Park/ }).click(); await row(/Veg Biryani.*₹75.*₹100/).waitFor(); await look(page, `${width}-4-review`);
    await row(/Veg Biryani/).click(); const panel = page.getByTestId("item-pricing"), pick = name => panel.getByRole("group", { name: "Number to change" }).getByRole("button", { name }).click();
    await panel.getByText("Operator is paid").first().waitFor(); await look(page, `${width}-5-item`);
    await pick("Our share"); await panel.getByRole("textbox", { name: "Our share" }).fill("25"); await panel.getByRole("textbox", { name: "Our share" }).blur(); await page.getByRole("button", { name: "Approve at ₹115" }).waitFor(); await panel.getByText("₹75.00").waitFor(); await look(page, `${width}-5-share`);
    await pick("Selling price"); await panel.getByRole("textbox", { name: "Selling price" }).fill("89"); await panel.getByRole("textbox", { name: "Selling price" }).blur(); await panel.getByRole("button", { name: /Operator profit 50%/ }).waitFor();
    await page.getByRole("button", { name: "Approve at ₹89" }).click(); await page.getByText("Nothing was approved.").waitFor(); await page.getByRole("button", { name: "Approve at ₹89" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(sent.at(-1), ["/9/approve", { items: [{ id: 1, sellingPrice: 89, sharePercent: 25 }] }]);
    await row(/Masala Chai/).click(); await pick("Operator profit"); await panel.getByRole("textbox", { name: "Operator profit" }).fill("60"); await panel.getByRole("textbox", { name: "Operator profit" }).blur();
    assert.equal(await page.getByRole("button", { name: /^Approve at/ }).count(), 0, "Changed numbers can't be approved over the operator's head"); await page.getByText("they need to agree first").waitFor(); await look(page, `${width}-6-changed`);
    await page.getByRole("button", { name: "Suggest these" }).click(); await page.getByRole("button", { name: "Send", exact: true }).click(); await page.getByText("Write a short reason.").waitFor(); await page.getByRole("button", { name: "The profit looks high for this item." }).click(); await look(page, `${width}-7-ask`);
    await page.getByRole("button", { name: "Send", exact: true }).click(); await row(/Masala Chai.*Waiting for reply/).waitFor(); assert.deepEqual(sent.at(-1), ["/9/items/4/ask", { message: "The profit looks high for this item.", cost: 10, profitPercent: 60 }]);
    await row(/Paneer/).click(); await page.getByRole("button", { name: "Ask why" }).click(); await page.getByLabel("Your question").fill("Why 80%?"); await page.getByRole("button", { name: "Send", exact: true }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(sent.at(-1)[1], { message: "Why 80%?" });
    await page.getByRole("button", { name: "Approve the 1 to decide" }).click(); await look(page, `${width}-8-all`); assert.equal(sent.length, 4, "Asks first"); await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click(); await row(/Fresh Lime Soda.*Approved/).waitFor(); await ours.context.close();

    // The location dropdown decides whose menus are listed, and changing it leaves an open menu.
    const many = await open("SUPER_ADMIN", width, height, "/admin/menu-reviews", { items: [dish(1, "Rice", "Veg Biryani", 50, 50)], places: [location, { id: 2, name: "Sample Heights", active: true }, { id: 4, name: "Sample Plaza", active: true }] }), list = many.page, cards = list.locator(".mr-cards li");
    const choose = async (from, to) => { await list.getByRole("button", { name: `Select location, currently ${from}` }).click(); await list.getByRole("button", { name: to, exact: true }).click(); };
    await cards.first().waitFor(); assert.equal(await cards.count(), 1); await cards.getByText("Sample Tech Park").waitFor(); await list.getByText("1 item to decide").waitFor();
    await choose("Sample Tech Park", "Sample Heights"); await cards.getByText("Sample Heights").waitFor(); assert.equal(await cards.count(), 1); assert.equal(await list.getByText("to decide").count(), 0); await look(list, `${width}-3b-other`);
    await choose("Sample Heights", "Sample Plaza"); await list.getByText("No menus from Sample Plaza").waitFor(); await list.getByText("1 item to decide at other locations").waitFor(); await look(list, `${width}-3c-none`);
    await choose("Sample Plaza", "All Locations"); await cards.nth(2).waitFor(); assert.equal(await cards.count(), 3);
    await list.getByRole("link", { name: /Sample Tech Park/ }).click(); await list.getByRole("button", { name: /Veg Biryani/ }).waitFor(); await choose("All Locations", "Sample Heights"); await cards.getByText("Sample Heights").waitFor(); assert.equal(await cards.count(), 1);
    await list.goto(`${origin}/admin/menu-reviews?review=9`); await list.getByRole("button", { name: /Veg Biryani/ }).waitFor(); await list.waitForTimeout(500); assert.ok(list.url().includes("review=9"), "A direct link still opens its menu"); await many.context.close();

    // A super admin's own upload: check the prices first, or put them on the menu at once.
    const boss = await open("SUPER_ADMIN", width, height, "/admin/menu", state), top = boss.page; await top.getByRole("link", { name: /Upload Excel/ }).click(); await top.locator("input[type=file]").setInputFiles(file); await top.getByRole("button", { name: "Put on menu" }).waitFor(); await top.getByRole("radio", { name: "Only add new" }).check(); await top.getByText("selling price").first().waitFor(); await look(top, `${width}-8b-ours`); await boss.context.close();

    // The operator: answers a question, agrees to a suggestion, adds an item, asks for a change.
    const theirs = await open("ADMIN", width, height, "/admin/menu-reviews", state), their = theirs.page, item = name => their.getByRole("button", { name });
    await their.getByText("3 need your answer").waitFor(); await noFees(their); await look(their, `${width}-9-operator`);
    await item(/Masala Chai/).click(); await their.getByText("Bro & Bro suggests ₹10 cost, profit 60% of cost").waitFor(); await their.getByText("You'd receive ₹16 for each one, instead of ₹26.").waitFor(); await look(their, `${width}-10-suggestion`); await their.getByRole("button", { name: "Accept these" }).click(); await their.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(theirs.sent.at(-1), ["/items/4/reply", { locationId: 1, cost: 10, profitPercent: 60 }]);
    await item(/Paneer/).click(); await their.getByRole("button", { name: "Send answer" }).click(); await their.getByText("Write your answer.").waitFor(); await their.getByLabel("Why these numbers?").fill("We use 150 g of paneer"); await their.getByLabel("Profit you expect (% of cost)").fill("70"); await their.locator(".mr-pay").getByText("₹102").waitFor(); await their.locator(".mr-pay").scrollIntoViewIfNeeded(); await look(their, `${width}-11-answer`); await their.getByRole("button", { name: "Send answer" }).click(); await item(/Paneer.*With Bro & Bro/).waitFor(); assert.deepEqual(theirs.sent.at(-1)[1], { locationId: 1, message: "We use 150 g of paneer", cost: 60, profitPercent: 70 });
    // Still with Bro & Bro, and they can correct it without giving a reason.
    await item(/Paneer/).click(); await their.getByRole("button", { name: "Edit cost or profit" }).click(); await their.getByText("instead of the ones you sent before").waitFor(); await their.getByLabel("Cost to make (₹)").fill("65"); await noPrice(their); await look(their, `${width}-11-correct`); await their.getByRole("button", { name: "Send for approval" }).click(); await their.getByRole("dialog").waitFor({ state: "hidden" });
    { const [row] = theirs.sent.at(-1)[1].rows; assert.deepEqual([row.cost, row.profitPercent], [65, 70]); }
    await item(/Veg Biryani/).click(); await their.getByText("You receive", { exact: true }).waitFor(); await noPrice(their); await noFees(their); await look(their, `${width}-12-approved`); await their.getByRole("button", { name: "Ask to change the cost or profit" }).click(); await their.getByLabel("Cost to make (₹)").fill("55"); await their.getByLabel("Why did it change?").fill("Rice costs more"); await their.getByRole("button", { name: "Send for approval" }).click(); await their.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(theirs.sent.at(-1)[1].rows, [{ name: "Veg Biryani", categoryName: "Rice", description: null, isVeg: "YES", cost: 55, profitPercent: 50 }]);
    await item("Add item").click(); await their.getByRole("button", { name: "Send for approval" }).click(); await their.getByText("Enter the item's name.").waitFor(); await their.getByLabel("Item name").fill("Lemon Rice"); await their.getByRole("combobox", { name: "Category" }).fill("Rice"); await their.getByLabel("Cost to make (₹)").fill("30"); await their.getByLabel("Profit you expect (% of cost)").fill("50"); await look(their, `${width}-13-add`); await their.getByRole("button", { name: "Send for approval" }).click(); await their.getByRole("dialog").waitFor({ state: "hidden" }); assert.equal(theirs.sent.at(-1)[1].rows[0].name, "Lemon Rice");
    // Their menu: what they receive, no charges, and no page that is ours alone.
    await their.goto(origin + "/admin/menu"); await their.getByText("You receive, profit 50% of cost").waitFor(); await their.getByText("₹75", { exact: true }).waitFor(); await their.getByText("Payout not approved yet").waitFor(); await noPrice(their); await noFees(their); await their.getByRole("link", { name: /with Bro & Bro/ }).waitFor(); await look(their, `${width}-14-menu`);
    await their.getByRole("button", { name: "Edit", exact: true }).first().click(); await their.getByRole("navigation", { name: "Edit menu item sections" }).getByRole("button", { name: "Your pay" }).click(); await their.getByRole("button", { name: "Ask to change the cost or profit" }).waitFor(); assert.equal(await their.getByTestId("item-pricing").count(), 0); await noPrice(their); await look(their, `${width}-15-editor`);
    // Costs of the whole menu, sent together.
    await their.goto(origin + "/admin/menu"); await their.getByRole("button", { name: /Missing costs/ }).click(); const whole = their.getByRole("dialog");
    await whole.getByRole("spinbutton", { name: "Making cost of Lime Juice" }).fill("12"); await whole.getByText("Needs a cost and a profit").waitFor(); await whole.getByRole("spinbutton", { name: "Profit on Lime Juice, %" }).fill("50"); await whole.getByText("You receive ₹18").waitFor();
    await whole.getByRole("tab", { name: /^All/ }).click(); await noPrice(their); await look(their, `${width}-17-whole`); await whole.getByRole("button", { name: "Send to Bro & Bro" }).click(); await their.getByText("1 dish sent to Bro & Bro").waitFor();
    assert.deepEqual(theirs.sent.at(-1)[1], { locationId: 1, fileName: "Costs and profits", rows: [{ name: "Lime Juice", categoryName: "Drinks", cost: 12, profitPercent: 50 }], note: "" });
    await their.goto(origin + "/admin/manage-menu"); await their.getByRole("heading", { name: "Add an item" }).waitFor();
    await their.goto(origin + "/admin/promotions"); await their.waitForURL(url => !url.pathname.includes("promotions")); await their.waitForTimeout(600); await look(their, `${width}-16-dashboard`); await theirs.context.close();

    // A food court of our own: its admin asks too, and sees no price, but nobody is paid out there.
    const own = await open("ADMIN", width, height, "/admin/menu", { ...state, own: true }), court = own.page;
    await court.getByText("Profit 50% of cost", { exact: true }).waitFor(); await court.getByText("Cost missing").waitFor(); assert.equal(await court.getByText(/You receive|Payout/).count(), 0); await noPrice(court); await look(court, `${width}-18-own-menu`);
    await court.getByTitle("Ask to change the cost or profit").first().click(); await court.getByText("Cost and profit together").waitFor(); await noPrice(court); await look(court, `${width}-19-own-ask`);
    await court.goto(origin + "/admin/menu-reviews"); await court.getByRole("heading", { name: "Menu approvals" }).waitFor(); await noPrice(court);
    for (const path of ["curated-combos", "combo-opportunities", "item-recommendations", "analytics/profitability"]) { await court.goto(`${origin}/admin/${path}`); await court.waitForURL(url => url.pathname === "/admin"); }
    await own.context.close();
    console.log("Menu approvals passed: " + width);
  }
} finally { await browser.close(); }
