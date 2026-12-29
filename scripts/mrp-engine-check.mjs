import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// The MRP products workspace: GST rates, a mixed supplier's bill, GST claims, profit, sharing and the CA's files. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const place = { id: 1, name: "Meenakshi Towers", active: true }, browser = await chromium.launch({ headless: true });
const rates = [0, 5, 18, 40].map((rate, i) => ({ id: i + 1, code: `GST_${rate}`, rate }));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const item = (id, name, categoryName, mrp, extra) => ({ id, name, pack: null, categoryName, mrp, missing: true, ...extra });
const setup = { companyGstin: "36ABCDE1234F1Z5", operatingModel: "SELF_OPERATED", rates, products: [
  item(1, "Coca-Cola Can 300ml", "Cool drinks", 40), item(2, "Apple Soda", "Cool drinks", 15), item(3, "Bisleri", "Water", 20, { pack: "1 litre" }), item(5, "Dark Fantasy", "Biscuits", 40, { missing: false, gstRate: 5, taxProfileId: 2, hsnSac: "1905" })] };
const draft = { bill: true, vendor: "Metro Cash and Carry", gstin: "36PQRSX1234F1Z9", buyerGstin: null, billNumber: "M-77", date: today, category: "INGREDIENTS", total: 1266.99, tax: 250, warnings: [],
  items: [{ name: "COCA-COLA CAN 300ML", quantity: 24, unit: "pc", amount: 816, gstRate: 40, hsn: "2202" }, { name: "BISLERI 1 LITRE", quantity: 24, unit: "pc", amount: 408, gstRate: 5, hsn: "2201" }] };
const bought = [{ id: 7, supplier: "Metro Cash and Carry", invoiceNumber: "M-70", invoiceDate: today, invoiceTotal: 816, inputTax: 233.14, quantity: 24, fileName: "metro.jpg", untouched: true }];
const batch = { id: 9, name: "Coca-Cola Can 300ml", invoiceNumber: "M-70", batchCode: "Not on the bill", quantity: 24, remaining: 21, writtenOff: 1, grossCost: 816, inputTax: 233.14, itcStatus: "PENDING", hsn: "2202", buyerGstin: "36ABCDE1234F1Z5", supplierGstin: "36PQRSX1234F1Z9" };
const batches = [batch, { ...batch, id: 10, invoiceNumber: "D-4", itcStatus: "INELIGIBLE", itcEvidence: "Our GST number is not on the bill", buyerGstin: null, writtenOff: 0 }];
const margins = [{ id: 1, orderNumber: "MT-101", saleDate: today, name: "Coca-Cola Can 300ml", quantity: 2, sales: 80, gst: 22.86, taxable: 57.14, grossCost: 68, credit: 19.43, margin: 8.57, status: "READY", operatorShare: 0, venueShare: 0.86, platformShare: 7.71 }, { id: 2, orderNumber: "MT-102", saleDate: today, name: "Bisleri", quantity: 1, sales: 20, gst: 0.95, status: "STOCK REVIEW" }];
const shelf = [{ id: 1, name: "Coca-Cola Can 300ml", variantIdentity: "DEFAULT", mrp: 40, costPrice: 24.29, taxProfileId: 4, taxableAmount: 28.57, hsnSac: "2202", active: true, categoryName: "Cool drinks", isVeg: true, assignments: [{ locationId: 1, availableQuantity: 15, lowStockThreshold: 5, visible: true, available: true }] }];
let sent = [];
function read(p) {
  const engine = "/api/mrp-product/engine";
  if (p === engine + "/setup") return setup;
  if (p === engine + "/purchases") return bought;
  if (p === engine + "/batches") return batches;
  if (p === engine + "/margins") return margins;
  if (p === engine + "/reconciliation") return { id: 3, buyerGstin: setup.companyGstin, period: today.slice(0, 7), rows: [{ supplierGstin: "36PQRSX1234F1Z9", invoiceNumber: "M-70", invoiceDate: today, bookTotal: 816, bookTax: 233.14, statementTotal: 816, statementTax: 233.14, status: "MATCHED_REVIEW_REQUIRED" }] };
  if (p === "/api/mrp-product/admin/products") return { content: shelf, totalPages: 1 };
  return p.startsWith("/api/locations") ? [place] : [];
}
async function open(width, path) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: 1, name: "Boss", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations: [place], defaultLocation: place, phone: "+910000004670" };
  await context.addInitScript(({ profile, place }) => { localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify({ ...place, selectedByUser: true })); }, { profile, place });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") { if (p.endsWith("/engine/read")) return route.fulfill({ json: draft, headers }); const raw = request.postData() || "", part = raw.match(/\{"supplier".*\}/); sent.push([method, p, part ? JSON.parse(part[0]) : raw.startsWith("{") ? JSON.parse(raw) : null]); return route.fulfill({ json: { id: 1 }, headers }); }
    return route.fulfill({ json: p === "/auth/me" ? profile : read(p), headers });
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message)); await page.goto(origin + path);
  return { page, context, problems };
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${out}/${name}.png`, fullPage, animations: "disabled" });
const fits = async (page, name) => { const wide = await page.evaluate(() => { const limit = innerWidth + 1, box = document.querySelector("[role=dialog]") || document.querySelector("main"); return [document.documentElement.scrollWidth > limit && "page", box.scrollWidth > box.clientWidth + 1 && "box", ...[...box.querySelectorAll("button, input, select, dd, b")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > limit || r.left < -1) && !e.closest(".as-chips") && !e.closest(".mrpe-tabs"); }).map(e => e.outerHTML.slice(0, 90))].filter(Boolean); }); assert.deepEqual(wide, [], `${name} runs off the screen`); };

const engine = "/api/mrp-product/engine";
try {
  for (const width of [320, 390, 1280]) {
    sent = [];
    const { page, context, problems } = await open(width, "/admin/mrp-product"), sheet = page.getByRole("dialog"), tab = name => page.getByRole("button", { name, exact: true }).click();
    await page.getByText("Coca-Cola Can 300ml").waitFor(); await page.getByText("15% profit").waitFor(); await fits(page, "products");
    // The product form shows its GST rate and the profit after GST.
    await page.getByRole("button", { name: /Coca-Cola/ }).click(); await sheet.getByRole("button", { name: "Edit price and details" }).click(); await sheet.getByText("₹11.43 of the MRP is GST.").waitFor();
    assert.equal(await sheet.getByRole("button", { name: "40%" }).getAttribute("aria-pressed"), "true"); await fits(page, "product"); await shot(page, `${width}-1-product`, false); await page.keyboard.press("Escape"); await sheet.waitFor({ state: "hidden" });
    // Rates for a whole shelf at once.
    await tab("GST"); await page.getByText("Usually 40% GST, HSN 2202").waitFor(); await fits(page, "gst"); await shot(page, `${width}-2-gst`);
    await page.getByRole("button", { name: "Set all 2" }).click(); await sheet.getByText("₹28.57 is the price and ₹11.43 is GST").waitFor(); await fits(page, "rate"); await sheet.getByRole("button", { name: "Save for 2 products" }).click(); await sheet.waitFor({ state: "hidden" });
    assert.deepEqual(sent, [["PUT", engine + "/product-gst", { productIds: [1, 2], taxProfileId: 4, hsnSac: "2202" }]]); sent = [];
    await page.getByRole("button", { name: "Check this GST" }).click(); const how = page.getByLabel(/How did you check/); assert.ok(await page.getByRole("button", { name: "Can claim", exact: true }).isDisabled()); await how.fill("In 2B"); await page.getByRole("button", { name: "Can claim", exact: true }).click(); await how.waitFor({ state: "hidden" });
    assert.deepEqual(sent, [["PUT", engine + "/batches/9/itc", { status: "ELIGIBLE", evidence: "In 2B" }]]); sent = [];
    // A bill with two GST rates and a delivery fee, read by AI, then saved.
    await tab("Purchases"); await page.getByRole("button", { name: "Add a bill" }).click(); await page.getByLabel("Bill (PDF or photo)").setInputFiles({ name: "metro.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") });
    await page.getByRole("button", { name: "Fill in from the bill" }).click(); await page.getByText("₹34 each, with GST.").waitFor();
    assert.deepEqual(await page.getByLabel("GST in it (₹)").evaluateAll(all => all.map(e => e.value)), ["233.14", "19.43"]); assert.equal(await page.getByLabel("Delivery and things not for sale (₹)").inputValue(), "42.99");
    await page.getByText(/can't be claimed. It becomes part of your cost/).waitFor(); await page.getByRole("button", { name: "Our number is on it" }).click(); await page.getByText(/can be claimed once this bill shows/).waitFor();
    await fits(page, "bill"); await shot(page, `${width}-3-bill`);
    await page.getByLabel("Bill total (₹)").fill("1300"); await page.getByText("₹33.01 of the bill is not entered yet.").waitFor(); assert.ok(await page.getByRole("button", { name: "Add to stock" }).isDisabled()); await page.getByLabel("Bill total (₹)").fill("1267");
    await page.getByRole("button", { name: "Add to stock" }).click(); await page.getByRole("button", { name: "Add a bill" }).waitFor();
    const saved = sent[0][2]; assert.deepEqual([saved.buyerGstin, saved.otherAmount, saved.lines.map(l => [l.productId, l.quantity, l.grossCost, l.gstRate, l.inputTax, l.hsn, l.batchCode])], ["36ABCDE1234F1Z5", 42.99, [[1, 24, 816, 40, 233.14, "2202", null], [3, 24, 408, 5, 19.43, "2201", null]]]); sent = [];
    await page.getByRole("button", { name: "Undo", exact: true }).click(); await fits(page, "undo"); await shot(page, `${width}-4-purchases`); await page.getByRole("button", { name: "Undo this bill" }).click(); await page.getByRole("button", { name: "Undo this bill" }).waitFor({ state: "hidden" }); assert.deepEqual(sent, [["POST", engine + "/purchases/7/cancel", null]]); sent = [];
    await tab("Profit"); await page.getByText("1 confirmed, 1 need something first").waitFor(); await page.getByText("Cost not known", { exact: true }).waitFor(); await fits(page, "profit"); await shot(page, `${width}-5-profit`);
    // Our own food court shares nothing. An operator's one gets a share for each product, worked out as it is typed.
    await tab("Operator’s share"); await page.getByText("Nothing to share here").waitFor(); setup.operatingModel = "OPERATOR_MANAGED"; await page.reload(); await page.getByText(/operator’s share not set/).waitFor();
    await tab("Operator’s share"); const share = page.getByLabel("Share of Coca-Cola Can 300ml (%)"); await share.fill("120"); assert.ok(await page.getByRole("button", { name: "Check the marked shares" }).isDisabled()); await share.fill("20"); await page.getByText("₹0.86", { exact: true }).waitFor(); await page.getByText("you ₹3.42").waitFor(); await fits(page, "sharing"); await shot(page, `${width}-6-sharing`);
    await page.getByRole("button", { name: "Save 1 share" }).click(); await page.getByText("Share saved.").waitFor(); assert.deepEqual(sent, [["PATCH", "/api/mrp-product/products/1/assignments/1/settings", { operatorSharePercent: 20 }]]); sent = [];
    await tab("Products"); await page.getByRole("button", { name: "Add product" }).click(); await sheet.getByLabel("Name", { exact: true }).fill("Our Cookies"); await sheet.getByLabel(/^MRP/).fill("105"); await sheet.getByLabel(/^You pay/).fill("60"); await sheet.getByRole("button", { name: "5%", exact: true }).click(); await sheet.getByRole("button", { name: "Add product" }).click(); await sheet.getByText("Enter the operator's share, from 0 to 100%.").waitFor();
    await sheet.getByLabel(/^Operator's share/).fill("25"); await sheet.getByText("₹10.00").waitFor(); await sheet.getByText("₹30.00").waitFor(); await fits(page, "new product"); await shot(page, `${width}-6-new-product`, false); await sheet.getByRole("button", { name: "Add product" }).click(); await sheet.waitFor({ state: "hidden" }); assert.equal(sent[0][2].operatorSharePercent, 25); setup.operatingModel = "SELF_OPERATED";
    await tab("For your CA"); await page.getByText("Matches", { exact: true }).waitFor(); assert.equal(await page.getByLabel("Our GST number").inputValue(), "36ABCDE1234F1Z5"); await fits(page, "accounts"); await shot(page, `${width}-7-accounts`);
    assert.deepEqual(problems, []); await context.close(); console.log(width, "ok");
  }
} finally { await browser.close(); }
