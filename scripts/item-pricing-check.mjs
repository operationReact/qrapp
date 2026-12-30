import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// Prices a dish at a vendor-operated and a self-operated location, then opens the earnings page. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const locations = [{ id: 1, name: "Meenakshi Towers", active: true }, { id: 2, name: "Pragati Nagar", active: true }];
const sentRates = [];
const rates = { gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18 };
const terms = {
  1: { ...rates, operatingModel: "OPERATOR_MANAGED", operatorName: "Spicy Kitchen", platformFee: 7, revenueShare: 10, defaultGstRate: 5 },
  2: { ...rates, operatingModel: "SELF_OPERATED", operatorName: null, platformFee: 0, revenueShare: 0, defaultGstRate: 5 },
};
const dish = { id: 101, name: "Veg Cheese Sandwich", price: 69, estimatedCost: 35, available: true, isVeg: true, category: { id: 1, name: "Sandwiches" }, orderingAvailability: "REGULAR_ONLY", productType: "PREPARED_FOOD" };
const row = { gst: 329, gateway: 162, commissionTax: 0, packedSales: 600, packedGst: 29, foodCost: 3500, sales: 6900, quantity: 100, orders: 80, quantityWithoutCost: 0, gatewayEstimated: true, itemId: 101, itemName: dish.name };
const vendorRow = { ...row, commissionTax: 201, locationId: 1, locationName: "Meenakshi Towers", operatorName: "Spicy Kitchen", operatingModel: "OPERATOR_MANAGED", platformFee: 460, revenueShare: 657, vendorReceives: 5292, vendorProfit: 1792, broEarns: 1117 };
const ownRow = { ...row, locationId: 2, locationName: "Pragati Nagar", operatorName: null, operatingModel: "SELF_OPERATED", platformFee: 0, revenueShare: 0, vendorReceives: 0, vendorProfit: 0, broEarns: 2909, quantityWithoutCost: 4 };
const unset = { ...row, locationId: 3, locationName: "New court", operatingModel: "NOT_SET", platformFee: 0, revenueShare: 0, orders: 3, sales: 210 };
const businessToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const browser = await chromium.launch({ headless: true });
async function open(locationId, width, path, failPricing = false, height = 727) {
  const profile = { id: 901, name: "Sample Admin", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations, defaultLocation: locations[locationId - 1] };
  const touch = width < 800;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  await context.addInitScript(({ profile, location }) => {
    localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" }));
    localStorage.setItem("active-location", JSON.stringify(location));
  }, { profile, location: locations[locationId - 1] });
  const saved = [];
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (p === "/menu/101" && request.method() === "PUT") { saved.push(request.postDataJSON()); return route.fulfill({ json: dish, headers }); }
    if (p === "/menu/item-pricing" && failPricing) return route.fulfill({ status: 500, json: {}, headers });
    const json = p === "/auth/me" ? profile : p.startsWith("/api/locations") ? locations : p === "/menu" ? [dish]
      : p === "/menu/item-pricing" ? { terms: terms[url.searchParams.get("locationId")], items: [{ id: 101, gstRate: 5, targetProfitPercent: 50 }] }
        : p === "/api/admin/item-pricing/rates" ? (request.method() === "PUT" ? (sentRates.push(request.postDataJSON()), { ...rates, platformFee: 7, revenueShare: 10, ...request.postDataJSON() }) : { ...rates, platformFee: 7, revenueShare: 10 })
          : p === "/api/admin/item-pricing/earnings" ? { locations: url.searchParams.get("to") < businessToday() ? [vendorRow] : [ownRow, vendorRow, unset], items: [ownRow, vendorRow], days: ["2026-12-23", "2026-12-24", "2026-12-25"].flatMap((day, i) => [{ ...ownRow, day, broEarns: 700 + i * 300 }, { ...vendorRow, day }]), ordersLeftOut: 2 }
            : p === "/api/admin/operating-models/locations" ? locations.map(l => ({ ...l, ...terms[l.id], platformCommission: 7, spaceCommission: 10 }))
              : p.startsWith("/api/analytics") || p.includes("dashboard") ? (p.includes("daily") ? [] : {}) : p.includes("inventory") ? { content: [], totalElements: 0 } : [];
    return route.fulfill({ json, headers });
  });
  const page = await context.newPage();
  await page.goto(origin + path);
  return { page, context, saved };
}
const fits = async (locator, name) => assert(await locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1), name + " overflows");
const editor = async page => {
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByRole("navigation", { name: "Edit menu item sections" }).getByRole("button", { name: "Pricing" }).click();
  return page.getByTestId("item-pricing");
};
// The numbers, the dial and what they earn are all in view before any scrolling.
const inView = async (page, panel, width) => {
  const [form, earn] = await Promise.all([page.locator("#edit-menu-form").boundingBox(), panel.locator(".ip-earn").boundingBox()]);
  assert(earn.y + earn.height <= form.y + form.height + 1, `Earnings are below the first screen at ${width}px`);
};
const pick = (panel, name) => panel.getByRole("group", { name: "Number to change" }).getByRole("button", { name }).click();
const box = (panel, name) => panel.getByRole("textbox", { name, exact: true });
const tile = (panel, name) => panel.getByRole("group", { name: "Number to change" }).getByRole("button", { name }).innerText().then(text => text.split("\n").pop());
// Slides the ruler as a finger (or a mouse on a computer) does. 10px is one unit; left is more.
async function slide(page, panel, by) {
  const dial = panel.getByTestId("dial");
  await dial.scrollIntoViewIfNeeded();
  const area = await dial.boundingBox(), x = area.x + area.width / 2, y = area.y + 20, touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  if (!touch) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - by, y, { steps: 8 }); await page.mouse.up(); return; }
  const cdp = await page.context().newCDPSession(page), send = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await send("touchStart", [{ x, y }]);
  for (let step = 1; step <= 8; step++) await send("touchMove", [{ x: x - by * step / 8, y }]);
  await send("touchEnd", []); await cdp.detach();
}
try {
  for (const width of [320, 360, 390, 1280]) {
    const { page, context, saved } = await open(1, width, "/admin/menu");
    const panel = await editor(page), fees = panel.getByRole("region", { name: "Bro & Bro fees" });
    // The agreed 50% is what the operator is paid at any price. Rs 69 was set by hand; from the 50% it works out to Rs 70.
    await panel.getByText("The operator's profit stays the same").waitFor(); await panel.getByText("Operated by").waitFor();
    assert.equal(await tile(panel, "Operator profit"), "50%"); await panel.getByText("₹52.50").waitFor();
    await panel.getByRole("button", { name: "Use ₹70" }).click(); assert.equal(await tile(panel, "Selling price"), "₹70"); await panel.getByText("worked out for you").waitFor(); await pick(panel, "Cost to make");
    assert.equal(await box(panel, "Cost to make").evaluate(el => getComputedStyle(el).fontSize), "32px", "The number is shrunk by the form's own input styles");
    await inView(page, panel, width); await fits(panel, "Pricing"); await page.screenshot({ path: `${out}/${width}-operator.png`, animations: "disabled" });
    // Sliding changes the cost, and the price and earnings follow at once.
    await slide(page, panel, 150); assert.equal(await tile(panel, "Cost to make"), "₹50"); assert.equal(await tile(panel, "Selling price"), "₹100");
    await panel.getByText("₹75.00").waitFor(); await panel.getByText("₹14.98").waitFor(); await panel.getByText("Difference, paid by Bro & Bro").waitFor();
    // Each fee and its own GST, and food GST, are separate lines.
    for (const text of [/^7% of ₹[\d.]+, the price before food GST$/, /^10% of ₹[\d.]+, the price before food GST$/, /^18% of ₹[\d.]+, the two fees above$/, /^5% of ₹[\d.]+, the price before food GST$/, /^1.99% of ₹[\d.]+, the selling price, \+ 18% GST on that fee$/, /^50% of ₹[\d.]+, the cost to make$/]) await panel.getByText(text).waitFor();
    assert.match(await fees.getByRole("row", { name: /^Platform fee/ }).innerText(), /₹6\.67\s*7%\s*₹1\.20\s*1\.26%\s*₹7\.87\s*8\.26%/);
    assert.match(await fees.getByRole("row", { name: /^Revenue share/ }).innerText(), /₹9\.52\s*10%\s*₹1\.71\s*1\.8%\s*₹11\.23\s*11\.8%/);
    assert.equal(await panel.getByText(/vendor/i).count(), 0, "The screen says operator, not vendor");
    await fees.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}/${width}-operator-fees.png`, animations: "disabled" });
    await pick(panel, "Operator profit"); await slide(page, panel, -100); assert.equal(await tile(panel, "Operator profit"), "40%");
    await panel.getByRole("button", { name: "Increase Operator profit" }).click(); assert.equal(await tile(panel, "Operator profit"), "41%");
    // Whatever price we set, the operator's profit stays, and what we earn or lose follows.
    await box(panel, "Operator profit").fill("50"); await pick(panel, "Selling price"); await box(panel, "Selling price").fill("92"); assert.equal(await tile(panel, "Operator profit"), "50%"); await panel.getByText("₹75.00").waitFor(); await panel.getByText("₹7.78").waitFor();
    await box(panel, "Selling price").blur(); await page.screenshot({ path: `${out}/${width}-operator-price-set.png`, animations: "disabled" });
    await slide(page, panel, 50); assert.equal(await tile(panel, "Selling price"), "₹97"); assert.equal(await tile(panel, "Operator profit"), "50%");
    await box(panel, "Selling price").fill("60"); await panel.getByText(/^Bro & Bro loses/).first().waitFor(); await panel.getByText("₹21.01").waitFor(); await panel.getByText("₹75.00").waitFor();
    await page.screenshot({ path: `${out}/${width}-operator-loss.png`, animations: "disabled" });
    await box(panel, "Selling price").blur(); await panel.getByRole("button", { name: "Use ₹100" }).click(); assert.equal(await tile(panel, "Selling price"), "₹100");
    // Our share of this one item: the price and every charge follow, and the operator is still paid ₹75.
    await pick(panel, "Our share"); assert.equal(await tile(panel, "Our share"), "17%"); await box(panel, "Our share").fill("25"); assert.equal(await tile(panel, "Selling price"), "₹115"); await panel.getByText("Platform fee 7% + revenue share 18%").waitFor(); await panel.getByText(/^18% of ₹109\.52, the price before food GST$/).waitFor(); await panel.getByText("₹75.00").waitFor();
    await box(panel, "Our share").blur(); await fits(panel, "Share"); await page.screenshot({ path: `${out}/${width}-operator-share.png`, animations: "disabled" });
    await box(panel, "Our share").fill("61"); await panel.getByText("Bro & Bro's share can be up to 60%.").waitFor(); await box(panel, "Our share").blur(); await panel.getByRole("button", { name: "Use the usual 17%" }).click(); assert.equal(await tile(panel, "Selling price"), "₹100");
    // A number past the usual range slides from where it is, and a tap leaves paise alone.
    await pick(panel, "Cost to make"); await box(panel, "Cost to make").fill("2500.50"); await box(panel, "Cost to make").blur();
    await slide(page, panel, 2); assert.equal(await tile(panel, "Cost to make"), "₹2500.50");
    await slide(page, panel, 50); assert.equal(await tile(panel, "Cost to make"), "₹2506");
    await box(panel, "Cost to make").fill("40"); const price = Number((await tile(panel, "Selling price")).slice(1));
    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=item-pricing]"));
    assert.deepEqual([saved[0].price, saved[0].estimatedCost, saved[0].targetProfitPercent], [price, 40, 50]);
    await context.close();
    const own = await open(2, width, "/admin/menu"), ownPanel = await editor(own.page);
    await ownPanel.getByText(/^Self-operated by/).waitFor(); await ownPanel.getByText("₹29.09").first().waitFor();
    assert.equal(await ownPanel.getByText(/Bro & Bro (fees|earns)|Platform fee/).count(), 0, "Self-operated has no fees");
    // The figure on the menu list is the one the owner typed: profit compared with cost.
    await inView(own.page, ownPanel, width); await own.page.getByText("₹29 profit, 83%").waitFor({ state: "attached" });
    await own.page.screenshot({ path: `${out}/${width}-own.png`, animations: "disabled" }); await own.context.close();
    const report = await open(1, width, "/admin/earnings"), main = report.page.getByTestId("earnings-page");
    await main.getByText("₹4,026").first().waitFor(); await fits(main, "Earnings");
    await report.page.screenshot({ path: `${out}/${width}-earnings.png`, fullPage: true, animations: "disabled" });
    await main.getByRole("button", { name: "Vendor operated" }).click(); await main.getByText("₹1,117").first().waitFor(); await report.context.close();
    const add = await open(1, width, "/admin/manage-menu"), form = add.page.getByTestId("item-pricing");
    await box(form, "Cost to make").fill("50"); await pick(form, "Operator profit"); await box(form, "Operator profit").fill("50");
    assert.equal(await tile(form, "Selling price"), "₹100");
    await form.scrollIntoViewIfNeeded(); await add.page.screenshot({ path: `${out}/${width}-add.png`, animations: "disabled" }); await add.context.close();
    const home = await open(1, width, "/admin"), money = home.page.getByTestId("money-panel");
    await money.getByRole("button", { name: /We earn/ }).getByText("₹4,026").waitFor();
    await fits(money, "Money panel"); assert.equal(await home.page.locator("[data-metric='Est. profit'], [data-metric='Total GST']").count(), 0, "Two different profit or GST figures are shown");
    await money.scrollIntoViewIfNeeded(); await home.page.screenshot({ path: `${out}/${width}-dashboard.png`, fullPage: true, animations: "disabled" });
    await money.getByRole("button", { name: /GST to pay/ }).click(); await money.getByText("GST on our fees").waitFor(); await money.getByText("GST on MRP products").waitFor();
    await money.getByRole("button", { name: /^24 Dec/ }).click(); await money.screenshot({ path: `${out}/${width}-dashboard-gst.png`, animations: "disabled" });
    await money.getByRole("button", { name: /Operators get/ }).click(); await money.getByText("Spicy Kitchen").waitFor(); await home.context.close();
    const ops = await open(1, width, "/admin/operators");
    await ops.page.getByRole("navigation", { name: "Operator management sections" }).getByRole("button", { name: "Food courts" }).click();
    const words = async () => (await ops.page.locator("body").innerText()), noPercent = async where => assert.doesNotMatch(await words(), /platform fee|revenue share|\d%/i, where);
    await ops.page.getByRole("button", { name: /paid (daily|weekly|monthly)|payment days/ }).first().click(); await ops.page.getByRole("group", { name: "They are paid" }).waitFor(); await noPercent("A food court's form asks for no percentage"); await ops.page.screenshot({ path: `${out}/${width}-food-court.png`, animations: "disabled" }); await ops.page.keyboard.press("Escape"); await ops.page.getByRole("group", { name: "They are paid" }).waitFor({ state: "detached" });
    await ops.page.getByRole("navigation", { name: "Operator management sections" }).getByRole("button", { name: "Money" }).click(); await ops.page.getByRole("button", { name: "Charges" }).click();
    await ops.page.getByLabel(/^Payment gateway fee/).waitFor(); await ops.page.screenshot({ path: `${out}/${width}-charges.png`, fullPage: true, animations: "disabled" });
    await ops.page.getByText("17%", { exact: true }).waitFor(); await ops.page.getByLabel(/^Platform fee/).fill("95"); await ops.page.getByText("Together they can't be more than 100%.").waitFor(); assert.ok(await ops.page.getByRole("button", { name: "Save charges" }).isDisabled());
    await ops.page.getByLabel(/^Platform fee/).fill("8"); await ops.page.getByText("18%", { exact: true }).waitFor(); await ops.page.getByRole("button", { name: "Save charges" }).click(); await ops.page.getByRole("button", { name: "Saved" }).waitFor();
    assert.deepEqual(sentRates.at(-1), { ...rates, platformFee: 8, revenueShare: 10 }); await ops.context.close();
    console.log("Item pricing passed: " + width);
  }
  // The price stays editable, and a saved profit % is left alone, when the charges cannot be loaded.
  const down = await open(1, 390, "/admin/menu", true), panel = await editor(down.page);
  await panel.getByText(/could not be loaded/).waitFor({ timeout: 30000 }); await pick(panel, "Selling price"); await box(panel, "Selling price").fill("75");
  await down.page.getByRole("button", { name: "Save Changes" }).click();
  await down.page.waitForFunction(() => !document.querySelector("[data-testid=item-pricing]"));
  assert.equal(down.saved[0].price, 75); assert(!("targetProfitPercent" in down.saved[0]));
} finally { await browser.close(); }
