// The super admin's exclusive menu with sample data: items, prices, stock bills, suppliers, payments and Excel. Nothing leaves the browser.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "/tmp/exclusive-menu";
mkdirSync(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
const day = n => new Date(Date.now() + 198e5 + n * 864e5).toISOString().slice(0, 10), browser = await chromium.launch();
const item = (productId, name, more) => ({ productId, name, brand: "Amma's Kitchen", pack: "250 g", description: null, isVeg: true, imageUrl: null, hsn: "2001", active: true, gstRate: 5, category: "Pickles", price: 130, printedMrp: null, cost: 80, profitPercent: 50, sharePercent: 20, visible: true, removed: false, supplierId: 1, supplierName: "Sri Foods", stock: 24, lowStockAt: 5, sold: 12, earned: 383.88, elsewhere: 0, suggested: 130, ...more });
const full = () => ({ operatorRun: true, operatorName: "Sample Operator", gatewayFee: 1.99, gatewayTax: 18, companyGstin: "36ABCDE1234F1Z5", categories: ["Pickles", "Podis"], others: [{ id: 9, name: "Other Tech Park", items: 14 }],
  items: [item(1, "Mango Pickle"), item(2, "Avakaya with a much longer name than usual", { stock: 3, cost: 92, suggested: 149, sold: 0 }), item(3, "Garlic Podi", { category: "Podis", brand: "Podi House", pack: "100 g", price: 65, suggested: 65, cost: 40, sharePercent: null, visible: false, stock: 0, sold: 0, supplierId: 2, supplierName: "New Foods" }), item(4, "Old Papad", { removed: true, visible: false, category: "Podis" })],
  month: { sold: 12, sales: 1560, gst: 74.28, cost: 960, operator: 105.12, gateway: 36.72, ours: 383.88 },
  suppliers: [{ id: 1, name: "Sri Foods", phone: "+919876543210", gstin: "36PQRSX1234F1Z9", upiId: "sri@okbank", paymentDays: 15, bills: 2, billed: 4100, paid: 2000, due: 2100, overdue: 100, nextDue: day(-2), items: 2, brands: "Amma's Kitchen" }, { id: 2, name: "New Foods", phone: "+919876500000", gstin: null, upiId: null, paymentDays: null, bills: 0, billed: 0, paid: 0, due: 0, overdue: 0, nextDue: null, items: 1, brands: "Podi House" }],
  bills: [{ id: 11, supplierId: 1, supplierName: "Sri Foods", billNumber: "B-104", billDate: day(-3), dueDate: day(12), total: 2000, other: 80, fileName: "bill.jpg", paid: 0, packs: 24, untouched: true, items: "Mango Pickle × 24" }, { id: 10, supplierId: 1, supplierName: "Sri Foods", billNumber: "B-98", billDate: day(-17), dueDate: day(-2), total: 2100, other: 0, fileName: null, paid: 2000, packs: 26, untouched: false, items: "Avakaya × 26" }],
  payments: [{ id: 5, supplierId: 1, supplierName: "Sri Foods", amount: 2000, paidOn: day(-4), method: "UPI", reference: "4417", undone: false, bills: "B-98" }] });
const none = () => ({ ...full(), items: [], bills: [], payments: [], suppliers: [], month: { sold: 0, sales: 0, gst: 0, cost: 0, operator: 0, gateway: 0, ours: 0 } });
const typed = (row, name, more) => ({ row, name, brand: "Amma", pack: "100 g", category: "Podis", veg: "YES", supplier: "New Foods", phone: "9876500000", cost: "40", profit: "50", share: "20", gst: "5", hsn: "", printed: "", stock: "12", ...more });
const rows = bad => [{ typed: typed(4, "Garlic Podi"), item: { name: "Garlic Podi", cost: 40, price: 65 }, supplierName: "New Foods", newSupplier: true, update: false, operatorGets: 4.38, ours: 15.99, errors: [] }, { typed: typed(5, "Curry Leaf Podi"), item: { name: "Curry Leaf Podi", cost: 40, price: 65 }, supplierName: "New Foods", newSupplier: true, update: true, operatorGets: 4.38, ours: 15.99, errors: bad ? ["Cost isn't a number."] : [] }];

async function open(width, height, path, state, role = "SUPER_ADMIN") {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700, serviceWorkers: "block" }), errors = [], sent = [], place = { id: 1, name: "Sample Tech Park", code: "SAMPLE", active: true };
  const user = { id: 1, name: "Sample", role, isAdmin: role !== "SUPER_ADMIN", locations: [place], defaultLocation: place };
  await context.addInitScript(([user, place]) => { localStorage.setItem("user", JSON.stringify({ ...user, info: user, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(place)); }, [user, place]);
  await context.route(url => url.origin !== origin, async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, give = (json, status = 200) => route.fulfill({ status, headers, json });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (!/broandbro|localhost|127\.0\.0\.1/.test(url.hostname)) return route.abort();
    if (request.method() !== "GET") sent.push([request.method(), p, /multipart/.test(request.headers()["content-type"] || "") ? request.postData() : request.postDataJSON?.() ?? null]);
    if (p.endsWith("/sheet/check")) { const bad = state.bad; state.bad = false; return give(rows(bad)); }
    if (p.endsWith("/sheet/save")) return give({ added: 1, updated: 1 });
    if (p === "/api/admin/exclusive-menu/items" && request.method() === "POST") return state.refuse ? give({ message: "Mango Pickle is already on this menu. Open it to change it." }, 409) : give({ productId: 7 });
    if (p === "/api/admin/exclusive-menu/suppliers") return give({ id: 2 });
    if (p === "/api/admin/exclusive-menu/copy") return give({ added: 14, skipped: 0 });
    if (p === "/api/admin/exclusive-menu") return give(state.menu);
    if (p.startsWith("/api/admin/exclusive-menu")) return request.method() === "GET" ? route.fulfill({ headers, body: "sheet" }) : give({ id: 1 });
    if (p === "/menu/item-pricing") return give(role === "SUPER_ADMIN" ? { terms: { operatingModel: "OPERATOR_MANAGED", platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18, defaultGstRate: 5 }, items: [] } : { operatorView: true, items: [] });
    if (p === "/api/admin/operator-extra-income") return give({ products: state.shares || [], from: day(0) });
    if (/auth\/me|\/users?\/me|\/me$/.test(p)) return give(user);
    if (/locations/.test(p)) return give(/locations\/\d+$/.test(p) ? place : [place]);
    return give(/count|summary|visibility|settings/.test(p) ? {} : []);
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + path);
  return { page, sent, context, errors };
}
async function look(page, name) { await page.waitForTimeout(400); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png` }); }

for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1280, 860]]) {
  // Nothing yet: what it is, and the ways to start.
  const fresh = await open(width, height, "/admin/exclusive-menu", { menu: none() }), first = fresh.page;
  await first.getByRole("heading", { name: "Your own menu, made to earn" }).waitFor(); await look(first, `${width}-1-empty`);
  await first.getByRole("button", { name: "Copy from another food court" }).click(); await first.getByRole("button", { name: /Other Tech Park/ }).click(); await first.getByText("14 items copied").waitFor(); await first.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(fresh.errors, []); await fresh.context.close();

  const state = { menu: full(), bad: true }, { page, sent, context, errors } = await open(width, height, "/admin/exclusive-menu", state), last = () => sent.filter(row => row[1].includes("exclusive-menu")).at(-1);
  await page.getByText("You earned this month").waitFor(); await page.getByText("₹383.88").first().waitFor(); await look(page, `${width}-2-items`);
  await page.getByRole("button", { name: /1\s*needs the operator's share/ }).click(); assert.equal(await page.getByText("Mango Pickle").count(), 0); await page.getByRole("button", { name: "Garlic Podi" }).first().waitFor(); await page.getByRole("button", { name: /1\s*needs the operator's share/ }).click();
  await page.getByLabel("Search items").fill("sri"); assert.equal(await page.getByText("Garlic Podi").count(), 0); await page.getByLabel("Search items").fill(""); await page.getByRole("button", { name: /^Removed/ }).click(); await page.getByText("Old Papad").waitFor(); await page.getByRole("button", { name: "All", exact: true }).click();

  // A new item: the price and who gets what, while typing.
  await page.getByRole("button", { name: "Add item", exact: true }).click(); const sheet = page.getByRole("dialog").last();
  await sheet.getByLabel("Item name").fill("Lime Pickle"); await sheet.getByLabel("Category").fill("Pickles"); await sheet.getByRole("combobox", { name: /Bought from/ }).selectOption("1"); await sheet.locator("#xm-cost").fill("80"); await sheet.locator("#xm-profitPercent").fill("50");
  await sheet.getByRole("button", { name: "Add at ₹130" }).click(); await sheet.getByText("Decide the operator's share before customers see it.").waitFor();
  await sheet.locator("#xm-sharePercent").fill("20"); await sheet.getByText("₹8.76", { exact: true }).waitFor(); await sheet.getByText("₹31.99", { exact: true }).waitFor(); await look(page, `${width}-3-item`);
  await sheet.getByRole("button", { name: "Set my own" }).click(); await sheet.getByLabel("Your price").fill("80"); await sheet.getByText(/You'd lose/).waitFor(); await sheet.getByRole("button", { name: "Work it out for me" }).click();
  await sheet.getByRole("button", { name: "Add at ₹130" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual([last()[2].name, last()[2].price, last()[2].cost, last()[2].sharePercent, last()[2].supplierId, last()[2].gstRate], ["Lime Pickle", null, 80, 20, 1, 5]);
  await page.getByRole("button", { name: /Mango Pickle/ }).first().click(); await page.getByRole("button", { name: "Remove from the menu" }).click(); await look(page, `${width}-4-edit`); await page.getByRole("button", { name: "Remove from the menu" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual(last().slice(0, 1).concat(last()[2]), ["PATCH", { removed: true }]);

  // What was bought: its real cost, and when it must be paid.
  await page.getByRole("button", { name: "Add stock" }).first().click(); const stock = page.getByRole("dialog");
  await stock.getByLabel("Bill number").fill("B-105"); await stock.getByLabel("How many").fill("24"); await stock.getByLabel("Paid in total").fill("2016"); await stock.getByText("₹84 each, ₹4 more than before").waitFor(); assert.equal(await stock.getByLabel("Pay by").inputValue(), day(15)); await look(page, `${width}-5-stock`);
  await stock.getByText("This bill charges GST").click(); await stock.getByText("Our GST number is on it").waitFor(); await stock.getByRole("button", { name: "Paid now" }).click(); await stock.getByRole("button", { name: "Add to stock" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.match(last()[2], /"quantity":24,"amount":2016/); assert.match(last()[2], /"withGst":true,"ourGstin":true/); assert.match(last()[2], /"payment":\{"amount":2016,"method":"UPI"/);

  await page.getByRole("button", { name: "Copy from another food court" }).waitFor(); await page.getByRole("button", { name: /^Stock bills/ }).click(); await page.getByText("₹100 left").waitFor(); await look(page, `${width}-6-bills`);
  await page.getByRole("button", { name: "Undo", exact: true }).click(); await page.getByText("Take these 24 packs back out of stock").waitFor(); await page.getByRole("button", { name: "Undo", exact: true }).click(); await page.getByRole("alertdialog").waitFor({ state: "hidden" }); assert.equal(last()[1], "/api/admin/exclusive-menu/bills/11/undo");
  await page.getByRole("button", { name: /^Suppliers/ }).click(); await page.getByText("₹100 is overdue.").waitFor(); await page.getByText("Overdue by 2 days").waitFor(); await look(page, `${width}-7-suppliers`);
  await page.getByRole("button", { name: "Pay", exact: true }).click(); const pay = page.getByRole("dialog"); assert.match(await pay.getByRole("link", { name: /Open your UPI app/ }).getAttribute("href"), /^upi:\/\/pay\?pa=sri%40okbank&pn=Sri%20Foods&am=2100\.00/); await look(page, `${width}-8-pay`);
  await pay.getByLabel("You paid").fill("2101"); assert.ok(await pay.getByRole("button", { name: "Save payment" }).isDisabled()); await pay.getByLabel("You paid").fill("500"); await pay.getByRole("button", { name: "Save payment" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); assert.deepEqual([last()[2].amount, last()[2].supplierId, last()[2].method, last()[2].billId], [500, 1, "UPI", null]);
  await page.getByRole("button", { name: "New supplier" }).click(); const supplier = page.getByRole("dialog"); await supplier.getByLabel("Supplier's name").fill("Third"); await supplier.getByRole("textbox", { name: "Phone +91" }).fill("9876511111"); await look(page, `${width}-9-supplier`); await supplier.getByRole("button", { name: "Save supplier" }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); assert.equal(last()[2].paymentDays, null);

  // The whole menu from Excel.
  await page.getByRole("button", { name: /^Items/ }).click(); await page.getByRole("button", { name: "Upload Excel" }).click(); await page.getByRole("heading", { name: "Upload your exclusive menu" }).waitFor(); await look(page, `${width}-10-upload`); const file = { name: "menu.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") };
  await page.locator("input[type=file]").setInputFiles(file); await page.getByRole("heading", { name: "Fix 1 row first" }).waitFor(); await page.getByText("Row 5: Cost isn't a number.").waitFor(); await look(page, `${width}-11-fix`);
  await page.locator("input[type=file]").setInputFiles(file); await page.getByRole("heading", { name: "2 items ready" }).waitFor(); await look(page, `${width}-12-ready`); await page.mouse.move(1, 1); await page.getByRole("button", { name: "Put on the menu" }).click(); await page.getByText("You earned this month").waitFor(); assert.equal(last()[2].length, 2);
  assert.deepEqual(errors, []); await context.close();

  // The same link: a super admin manages the menu, an operator sees their share. Neither lands on the dashboard.
  const old = await open(width, height, "/admin/extra-income", { menu: full() }); await old.page.waitForURL("**/admin/exclusive-menu"); await old.page.getByText("You earned this month").waitFor(); await old.context.close();
  const operator = await open(width, height, "/admin/extra-income", { menu: full() }, "ADMIN"); await operator.page.getByText("You earned", { exact: true }).waitFor(); assert.match(operator.page.url(), /extra-income/);
  await operator.page.getByText("No products yet").waitFor(); assert.equal(await operator.page.locator(".ex-hero").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(216, 29, 49)"); await look(operator.page, `${width}-13-operator-empty`); assert.deepEqual(operator.errors, []); await operator.context.close();
  const share = (id, name, more) => ({ id, name, brand: "Amma's Kitchen", pack: "250 g", price: 130, amount: 8.76, before: null, changedAt: `${day(-1)}T06:00:00Z`, sharePercent: 20, profit: 43.81, sold: 12, earned: 105.12, ...more });
  const selling = await open(width, height, "/admin/extra-income", { menu: full(), shares: [share(1, "Mango Pickle", { before: 6 }), share(2, "Avakaya with a much longer name than usual", { before: 10, sold: 0, earned: 0 }), share(3, "Garlic Podi", { amount: null, sharePercent: null, profit: null, sold: 0, earned: 0 })] }, "ADMIN");
  await selling.page.getByText("Mango Pickle").first().waitFor(); await selling.page.getByText("Not decided yet").waitFor(); await look(selling.page, `${width}-14-operator-products`); assert.deepEqual(selling.errors, []); await selling.context.close();
  console.log(`Exclusive menu passed: ${width}`);
}
await browser.close();
