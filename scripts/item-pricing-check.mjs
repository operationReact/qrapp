import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// Prices a dish at a vendor-operated and a self-operated location, then opens the earnings page. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const locations = [{ id: 1, name: "Meenakshi Towers", active: true }, { id: 2, name: "Pragati Nagar", active: true }];
const rates = { gatewayFee: 1.99, gatewayTax: 18, commissionTax: 0 };
const terms = {
  1: { ...rates, operatingModel: "OPERATOR_MANAGED", operatorName: "Spicy Kitchen", platformFee: 7, revenueShare: 10, defaultGstRate: 5 },
  2: { ...rates, operatingModel: "SELF_OPERATED", operatorName: null, platformFee: 0, revenueShare: 0, defaultGstRate: 5 },
};
const dish = { id: 101, name: "Veg Cheese Sandwich", price: 69, estimatedCost: 35, available: true, isVeg: true, category: { id: 1, name: "Sandwiches" }, orderingAvailability: "REGULAR_ONLY", productType: "PREPARED_FOOD" };
const row = { gst: 329, gateway: 162, commissionTax: 0, foodCost: 3500, sales: 6900, quantity: 100, orders: 80, quantityWithoutCost: 0, gatewayEstimated: true, itemId: 101, itemName: dish.name };
const vendorRow = { ...row, locationId: 1, locationName: "Meenakshi Towers", operatorName: "Spicy Kitchen", operatingModel: "OPERATOR_MANAGED", platformFee: 460, revenueShare: 657, vendorReceives: 5292, vendorProfit: 1792, broEarns: 1117 };
const ownRow = { ...row, locationId: 2, locationName: "Pragati Nagar", operatorName: null, operatingModel: "SELF_OPERATED", platformFee: 0, revenueShare: 0, vendorReceives: 0, vendorProfit: 0, broEarns: 2909, quantityWithoutCost: 4 };
const unset = { ...row, locationId: 3, locationName: "New court", operatingModel: "NOT_SET", platformFee: 0, revenueShare: 0, orders: 3, sales: 210 };
const browser = await chromium.launch({ headless: true });
async function open(locationId, width, path, failPricing = false, height = 727) {
  const profile = { id: 901, name: "Sample Admin", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations, defaultLocation: locations[locationId - 1] };
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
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
        : p === "/api/admin/item-pricing/rates" ? rates
          : p === "/api/admin/item-pricing/earnings" ? { locations: [ownRow, vendorRow, unset], items: [ownRow, vendorRow], ordersLeftOut: 2 }
            : p === "/api/admin/operating-models/locations" ? locations.map(l => ({ ...l, ...terms[l.id], platformCommission: 7, spaceCommission: 10 }))
              : p.includes("inventory") ? { content: [], totalElements: 0 } : [];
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
const oneScreen = async (page, width) => {
  const form = await page.locator("#edit-menu-form").evaluate(el => ({ needs: el.scrollHeight, has: el.clientHeight }));
  assert(form.needs <= form.has + 1, `Pricing needs scrolling at ${width}px: ${JSON.stringify(form)}`);
};
try {
  for (const width of [320, 360, 390, 1280]) {
    const { page, context, saved } = await open(1, width, "/admin/menu");
    const panel = await editor(page), price = panel.getByLabel("Selling price");
    await panel.getByText("Worked out for you").waitFor();
    await panel.getByText("₹11.17").first().waitFor(); await panel.getByText("₹17.92").first().waitFor(); await panel.getByText("51% of cost").waitFor();
    // Everything about the price is on one screen, even at a vendor location with every charge showing.
    await oneScreen(page, width);
    await fits(panel, "Vendor pricing"); await page.screenshot({ path: `${out}/${width}-vendor-auto.png`, animations: "disabled" });
    await price.fill("40"); await panel.getByText(/^Vendor loses/).waitFor();
    await page.screenshot({ path: `${out}/${width}-vendor-loss.png`, animations: "disabled" });
    await panel.getByRole("button", { name: "Use ₹69 instead" }).click(); assert.equal(await price.inputValue(), "69");
    await panel.getByLabel(/^Cost to make one/).fill("40"); assert.equal(await price.inputValue(), "79");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=item-pricing]"));
    assert.deepEqual([saved[0].price, saved[0].estimatedCost, saved[0].targetProfitPercent], [79, 40, 50]);
    await context.close();
    const own = await open(2, width, "/admin/menu"), ownPanel = await editor(own.page);
    await ownPanel.getByText("Self-operated by Bro & Bro").waitFor(); await ownPanel.getByText("₹29.09").first().waitFor();
    assert.equal(await ownPanel.getByText(/Bro & Bro fees/).count(), 0, "Self-operated has no fees");
    // The figure on the menu list is the one the owner typed: profit compared with cost.
    await oneScreen(own.page, width); await own.page.getByText("₹29 profit, 83%").waitFor({ state: "attached" });
    await own.page.screenshot({ path: `${out}/${width}-own.png`, animations: "disabled" }); await own.context.close();
    const report = await open(1, width, "/admin/earnings"), main = report.page.getByTestId("earnings-page");
    await main.getByText("₹4,026").first().waitFor(); await fits(main, "Earnings");
    await report.page.screenshot({ path: `${out}/${width}-earnings.png`, fullPage: true, animations: "disabled" });
    await main.getByRole("button", { name: "Vendor operated" }).click(); await main.getByText("₹1,117").first().waitFor(); await report.context.close();
    const add = await open(1, width, "/admin/manage-menu"), form = add.page.getByTestId("item-pricing");
    await form.getByLabel(/^Cost to make one/).fill("35"); await form.getByLabel(/^Profit for the vendor/).fill("50");
    assert.equal(await form.getByLabel("Selling price").inputValue(), "69");
    await form.scrollIntoViewIfNeeded(); await add.page.screenshot({ path: `${out}/${width}-add.png`, animations: "disabled" }); await add.context.close();
    const ops = await open(1, width, "/admin/operators");
    await ops.page.getByRole("navigation", { name: "Operator management sections" }).getByRole("button", { name: "Locations" }).click();
    await ops.page.getByLabel(/^Payment gateway fee/).waitFor(); await ops.page.screenshot({ path: `${out}/${width}-charges.png`, fullPage: true, animations: "disabled" }); await ops.context.close();
    console.log("Item pricing passed: " + width);
  }
  // The price stays editable, and a saved profit % is left alone, when the charges cannot be loaded.
  const down = await open(1, 390, "/admin/menu", true), panel = await editor(down.page);
  await panel.getByText(/could not be loaded/).waitFor({ timeout: 30000 }); await panel.getByLabel("Selling price").fill("75");
  await down.page.getByRole("button", { name: "Save Changes" }).click();
  await down.page.waitForFunction(() => !document.querySelector("[data-testid=item-pricing]"));
  assert.equal(down.saved[0].price, 75); assert(!("targetProfitPercent" in down.saved[0]));
} finally { await browser.close(); }
