import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// MRP products from the first setting to the settlement: terms, GST rates, a supplier's bill, its stock and the month's figures. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const place = { id: 1, name: "Meenakshi Towers", active: true }, browser = await chromium.launch({ headless: true });
const rates = [0, 5, 18, 40].map((rate, i) => ({ id: i + 1, code: `GST_${rate}`, rate }));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const locations = [
  { id: 1, name: "Meenakshi Towers", revisionId: 5, operatingModel: "SELF_OPERATED", products: 9 },
  { id: 2, name: "Gebbs Healthcare Solutions, Hitech City", revisionId: 6, operatingModel: "OPERATOR_MANAGED", operatorId: 4, operatorName: "Spicy Treatz Food Services", platformFee: 7, revenueShare: 10, products: 4 },
  { id: 3, name: "Pragati Nagar", revisionId: 7, operatingModel: "OPERATOR_MANAGED", operatorId: 5, operatorName: "Annapurna Foods", operatorGstin: "36AAAAA1111A1Z1", operatorAddress: "Kukatpally", platformFee: 7, revenueShare: 10, mrpSeller: "COMPANY", mrpCommission: 5, products: 1 },
];
const product = (id, name, categoryName, mrp, extra) => ({ id, name, pack: "300 ml", categoryName, mrp, locations: "Meenakshi Towers", missing: true, ...extra });
const products = [product(1, "Thums Up", "Cool drinks", 40), product(2, "Sprite", "Cool drinks", 40), product(3, "Bisleri", "Water", 20, { pack: "1 litre" }), product(4, "Pocket comb", "Other", 15, { pack: null }), product(5, "Dark Fantasy", "Biscuits", 40, { missing: false, gstRate: 5, taxProfileId: 2, hsnSac: "1905" })];
const setup = { locations, products, rates, tcsPercent: 0.5, commissionTax: 18, gatewayFee: 1.99, gatewayTax: 18, companyGstin: "36ABCDE1234F1Z5" };
const report = { ownLocations: [{ locationId: 1, locationName: "Meenakshi Towers", operatingModel: "SELF_OPERATED", orders: 21, sales: 685.71, tax: 274.29, handling: 0 }], ownRates: [{ rate: 40, quantity: 24, sales: 685.71, tax: 274.29 }],
  bills: [{ id: 1, vendorName: "Metro", billNumber: "77", billDate: today, locationName: "Meenakshi Towers", total: 816, tax: 233.14, gstCredit: true }, { id: 2, vendorName: "Zepto", billDate: today, locationName: "Meenakshi Towers", total: 172.77, tax: 8.22, gstCredit: false }],
  operators: [{ operatorId: 4, operatorName: "Spicy Treatz Food Services", gstin: "36BBBBB1111B1Z1", locationName: "Gebbs", orders: 20, sales: 685.71, tax: 274.29, share: 34.29, shareTax: 6.17, tcs: 3.43 }], collected: 274.29, credit: 233.14, toPay: 41.15, commissionTax: 18, tcsPercent: 0.5, notCounted: { termsNotSet: 3, typeNotSet: 0, unfinished: 1 } };
const preview = { orders: 1, collected: 960, foodSales: 0, foodTax: 0, mrpSales: 685.71, mrpTax: 274.29, companyMrpCollected: 0, appCommission: 0, spaceCommission: 0, mrpShare: 34.29, mrpHandling: 0, operatorDue: 925.71, gatewayCharges: 22.54, gatewayEstimatedOrders: 1, commissionTaxRate: 18, commissionTax: 6.17, tcsRate: 0.5, withholding: 3.43, payable: 893.57 };
const bill = { id: 31, status: "REVIEW", fileName: "metro.jpg", contentType: "image/jpeg", pages: 1, vendorName: "Metro", billNumber: "77", billDate: today, category: "MRP_STOCK", totalAmount: 816, taxAmount: 233.14, buyerGstin: "36ABCDE1234F1Z5", summary: "Cola", warnings: [], items: [{ name: "THUMS UP 300ML PET", quantity: 24, unit: "pc", rate: 24.29, amount: 582.86 }] };
const shelf = [{ id: 1, name: "Thums Up", variantIdentity: "300 ml", mrp: 40, costPrice: 24.29, taxProfileId: 4, taxableAmount: 28.57, hsnSac: "2202", active: true, categoryName: "Cool drinks", isVeg: true, assignments: [{ locationId: 1, availableQuantity: 24, lowStockThreshold: 5, visible: true, available: true }] }];
let sent = [], bills = [];
function read(p, url) {
  if (p === "/api/admin/mrp-gst") return setup;
  if (p === "/api/admin/mrp-gst/report") return report;
  if (p === "/menu/mrp-gst-rates") return rates;
  if (p === "/api/admin/expense-bills") return bills;
  if (p === "/api/admin/expense-bills/buyer") return { company: true, name: "Bro & Bro", gstin: "36ABCDE1234F1Z5" };
  if (p === "/api/admin/location-expenses") return { expenses: [], categories: [], total: 0 };
  if (p === "/api/admin/expense-bills/history") return { expenses: [], more: false };
  if (p === "/api/mrp-product/admin/products") return { content: shelf, totalPages: 1 };
  if (p === "/api/admin/operating-models/operators") return [{ id: 4, legalName: "Spicy Treatz Food Services" }];
  if (p === "/api/admin/operating-models/locations") return locations.map(l => ({ ...l, active: true, platformCommission: l.platformFee, spaceCommission: l.revenueShare, settlementCycle: "WEEKLY" }));
  if (p === "/api/admin/operating-models/settlement-preview") return url.searchParams.get("operatorId") === "4" ? preview : { orders: 0 };
  return p.startsWith("/api/locations") ? [place] : [];
}
async function open(width, path) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: 1, name: "Boss", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations: [place], defaultLocation: place, phone: "+910000004670" };
  await context.addInitScript(({ profile, place }) => { localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify({ ...place, selectedByUser: true })); }, { profile, place });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (p.endsWith("/file")) return route.fulfill({ status: 404, headers });
    if (method !== "GET") { sent.push([method, p, request.postDataJSON()]); if (p.endsWith("/approve")) bills = []; return route.fulfill({ json: { id: 1 }, headers }); }
    return route.fulfill({ json: p === "/auth/me" ? profile : read(p, url), headers });
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message)); await page.goto(origin + path);
  return { page, context, problems };
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${out}/${name}.png`, fullPage, animations: "disabled" });
const fits = async (page, name) => { const wide = await page.evaluate(() => { const limit = innerWidth + 1, box = document.querySelector("[role=dialog]") || document.querySelector("main"); return [document.documentElement.scrollWidth > limit && "page", box.scrollWidth > box.clientWidth + 1 && "box", ...[...box.querySelectorAll("button, input, select, dd, b")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > limit || r.left < -1) && !e.closest(".as-chips"); }).map(e => e.outerHTML.slice(0, 90))].filter(Boolean); }); assert.deepEqual(wide, [], `${name} runs off the screen`); };
try {
  for (const width of [320, 390, 1280]) {
    sent = []; bills = [bill];
    const { page, context, problems } = await open(width, "/admin/mrp-gst"), sheet = page.getByRole("dialog");
    await page.getByRole("button", { name: /Gebbs/ }).getByText("Choose who buys the stock").waitFor(); await fits(page, "locations"); await shot(page, `${width}-1-locations`);
    // The operator buys their own stock: a GST number is needed before it can be saved.
    await page.getByRole("button", { name: /Gebbs/ }).click(); await sheet.getByRole("radio", { name: /Spicy Treatz/ }).check(); const save = sheet.getByRole("button", { name: "Save for new orders" }); assert.ok(await save.isDisabled());
    await sheet.getByLabel(/^GST number of/).fill("36 bbbbb1111b1z1"); await sheet.getByLabel("Address on their bills").fill("Hitech City"); await sheet.getByText("₹893.57").waitFor(); await sheet.getByText("5% of ₹685.71, the price without GST").waitFor();
    await sheet.getByText("GST Spicy Treatz Food Services pays").waitFor(); await fits(page, "terms"); await shot(page, `${width}-2-terms`, false); await save.scrollIntoViewIfNeeded(); await shot(page, `${width}-2-terms-end`, false);
    await sheet.getByLabel("Share, percent").fill("6"); await sheet.getByText("6% of ₹685.71, the price without GST").waitFor(); await save.click(); await sheet.waitFor({ state: "hidden" });
    assert.deepEqual(sent, [["PUT", "/api/admin/mrp-gst/operators/4", { gstin: "36BBBBB1111B1Z1", businessAddress: "Hitech City" }], ["PUT", "/api/admin/mrp-gst/locations/2", { mrpSeller: "OPERATOR", mrpCommission: 6, expectedRevisionId: 6 }]]); sent = [];
    await page.getByRole("button", { name: /^Meenakshi/ }).click(); await sheet.getByText("Bro & Bro's profit").waitFor(); await sheet.getByText("₹41.15").waitFor(); await fits(page, "own"); await page.keyboard.press("Escape");
    // Rates: a whole shelf at once, leaving one out.
    await page.getByRole("tab", { name: /GST rates/ }).click(); await page.getByText("Usually 40% GST, HSN 2202").waitFor(); await fits(page, "rates"); await shot(page, `${width}-3-rates`);
    await page.getByRole("button", { name: "Set all 2" }).click(); await sheet.getByText("₹28.57 is the price and ₹11.43 is GST").waitFor(); await fits(page, "rate sheet"); await shot(page, `${width}-4-rate`, false);
    await sheet.getByRole("button", { name: "Sprite" }).click(); await sheet.getByRole("button", { name: "Save", exact: false }).last().click(); await sheet.waitFor({ state: "hidden" }); assert.deepEqual(sent, [["PUT", "/api/admin/mrp-gst/products", { productIds: [1], taxProfileId: 4, hsnSac: "2202" }]]); sent = [];
    await page.getByRole("tab", { name: "Month end" }).click(); await page.locator(".kh-total").getByText("₹41.15").waitFor(); await page.getByText("GST claimed", { exact: true }).waitFor(); await fits(page, "month"); await shot(page, `${width}-5-month`);
    // A supplier's bill: GST claimed because our number is on it, then its stock at the price without GST.
    await page.goto(origin + "/admin/location-expenses"); const card = page.getByTestId("bill-card"); assert.ok(await card.getByRole("checkbox", { name: /Bro & Bro GST number/ }).isChecked()); await fits(page, "bill"); await card.scrollIntoViewIfNeeded(); await shot(page, `${width}-6-bill`);
    await card.getByRole("button", { name: "Approve" }).click(); await sheet.getByRole("heading", { name: "Add this stock to the shelf" }).waitFor(); assert.equal(await sheet.getByLabel("Pieces").inputValue(), "24"); assert.equal(await sheet.getByLabel("Cost of one (₹)").inputValue(), "24.29"); await fits(page, "stock"); await shot(page, `${width}-7-stock`, false);
    await sheet.getByRole("button", { name: /Add stock worth/ }).click(); await sheet.waitFor({ state: "hidden" });
    assert.deepEqual([sent[0][2].category, sent[0][2].taxAmount, sent[0][2].gstCredit], ["MRP_STOCK", "233.14", true]); assert.deepEqual(sent[1], ["POST", "/api/admin/expense-bills/31/stock", { lines: [{ productId: 1, quantity: 24, cost: 24.29 }] }]); sent = [];
    // The product form shows profit after GST.
    await page.goto(origin + "/admin/mrp-product"); await page.getByRole("button", { name: /Thums Up/ }).click(); await sheet.getByRole("button", { name: "Edit price and details" }).click(); await sheet.getByText("₹11.43 of the MRP is GST.").waitFor(); assert.equal(await sheet.getByRole("button", { name: "40%" }).getAttribute("aria-pressed"), "true"); await fits(page, "product"); await shot(page, `${width}-8-product`, false);
    // The settlement arrives worked out.
    await page.goto(origin + "/admin/operators"); await page.getByTestId("operator-workspace").getByRole("button", { name: "Finance" }).click(); await page.getByRole("button", { name: "Settlements" }).click(); await page.getByRole("button", { name: "New draft" }).click(); await sheet.getByLabel("Operator").selectOption("4"); await sheet.getByLabel("Food court").selectOption("2");
    const sum = sheet.getByTestId("settlement-preview"); await sum.getByText("₹893.57").waitFor(); assert.equal(await sheet.getByLabel("TCS on their MRP sales (₹)").inputValue(), "3.43"); await fits(page, "settlement"); await sum.scrollIntoViewIfNeeded(); await shot(page, `${width}-9-settlement`, false);
    await sheet.getByLabel("Payment company fee with GST (₹)").fill("20"); await sum.getByText("₹896.11").waitFor();
    assert.deepEqual(problems, []); await context.close(); console.log(width, "ok");
  }
} finally { await browser.close(); }
