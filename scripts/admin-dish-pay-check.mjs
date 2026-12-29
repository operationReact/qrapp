import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// The menu as a food court's admin sees it: making cost, profit and what they receive, and never a selling price. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const place = { id: 1, name: "Meenakshi Towers", active: true };
const dish = (id, name, price, cost, category, more = {}) => ({ id, name, price, estimatedCost: cost, available: true, isVeg: true, description: "Fresh", category: { id: category === "Rice" ? 1 : 2, name: category }, orderingAvailability: "REGULAR_ONLY", productType: "PREPARED_FOOD", ...more });
// Every selling price here has 137 in it, so one look for that number finds any that leaks.
const menu = [dish(101, "Veg Biryani", 1137, 50, "Rice"), dish(102, "Curd Rice", 2137, 30, "Rice"), dish(103, "Masala Dosa with a rather long name", null, 25, "Tiffin", { available: false }), dish(104, "Idli", 3137, null, "Tiffin")];
const none = { waitingCost: null, waitingProfitPercent: null };
const dishes = [{ id: 101, cost: 50, profitPercent: 50, receives: 75.4, ...none }, { id: 102, cost: 30, profitPercent: 60, receives: 48, waitingCost: 34, waitingProfitPercent: 60 },
  { id: 103, cost: 25, profitPercent: 80, receives: null, waitingCost: 25, waitingProfitPercent: 80 }, { id: 104, cost: null, profitPercent: null, receives: 31.2, ...none }];
const browser = await chromium.launch({ headless: true });
async function open(width, path, role = "ADMIN", height = 760) {
  const profile = { id: 902, name: "Court Admin", role, isAdmin: true, isSuperUser: false, locations: [place], defaultLocation: place };
  const touch = width < 800, sent = [];
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  await context.addInitScript(({ profile, place }) => {
    localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" }));
    localStorage.setItem("active-location", JSON.stringify(place));
  }, { profile, place });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") { sent.push({ method, p, body: request.postData() || "" }); }
    if (p === "/menu" && method === "POST") return route.fulfill({ status: 201, json: { id: 900 }, headers });
    if (p === "/admin/menu/bulk-estimated-cost") return route.fulfill({ json: { updated: request.postDataJSON().length, errors: [] }, headers });
    const json = p === "/auth/me" ? profile : p.startsWith("/api/locations") ? [place] : p === "/menu" ? menu : p === "/menu/item-pricing" ? { pricesHidden: true, dishes }
      : p === "/categories" ? [{ id: 1, name: "Rice" }, { id: 2, name: "Tiffin" }] : p.includes("dashboard") || p.includes("summary") ? {} : [];
    return route.fulfill({ json, headers });
  });
  const page = await context.newPage();
  await page.goto(origin + path);
  return { page, context, sent };
}
const noPrice = async (page, where) => {
  const text = await page.locator("body").evaluate(body => body.innerText + [...body.querySelectorAll("input")].map(input => input.value).join(" "));
  assert(!text.includes("137"), `A selling price shows ${where}`); assert(!/platform fee|revenue share|selling price|GST/i.test(text), `A price or fee is named ${where}`);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Sideways scroll ${where}`);
};
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png`, animations: "disabled" });
const card = (page, name) => page.locator("article").filter({ hasText: name });
try {
  for (const width of [320, 390, 820, 1280]) {
    const { page, context, sent } = await open(width, "/admin/menu");
    await card(page, "Veg Biryani").getByText("₹75.40").waitFor(); await card(page, "Veg Biryani").getByText("You receive, 50% profit").waitFor();
    await card(page, "Curd Rice").getByText("With Bro & Bro").waitFor(); await card(page, "Curd Rice").getByText("Cost ₹34").waitFor();
    await card(page, "Masala Dosa").getByText("On its way to the menu").waitFor(); await card(page, "Idli").getByText("Cost missing").waitFor();
    await noPrice(page, `on the menu at ${width}`); await shot(page, `${width}-menu`);
    // The cost button opens the dish at its numbers. Saving sends them, and no price.
    await card(page, "Veg Biryani").getByTitle("Edit cost price").click();
    const pay = page.getByTestId("dish-pay"); await pay.getByText("You receive", { exact: true }).waitFor(); await pay.getByText("₹75.40").waitFor();
    await noPrice(page, `in the editor at ${width}`); await shot(page, `${width}-edit`);
    await pay.getByRole("textbox", { name: "Making cost" }).fill("60"); await pay.getByText("₹90").waitFor(); await pay.getByText("Bro & Bro checks this change").waitFor();
    await shot(page, `${width}-edit-changed`);
    await page.getByRole("button", { name: "Save Changes" }).click(); await page.getByText("Sent to Bro & Bro.").waitFor();
    let body = JSON.parse(sent.at(-1).body); assert.equal(body.estimatedCost, 60); assert.equal(body.targetProfitPercent, 50); assert(!("price" in body));
    // Changing only the words sends no numbers.
    await card(page, "Veg Biryani").getByRole("button", { name: "Edit", exact: true }).click();
    await page.locator("#edit-menu-form textarea").first().fill("Slow cooked"); await page.waitForTimeout(150);
    await page.getByRole("button", { name: "Save Changes" }).click(); await page.locator("#edit-menu-form").waitFor({ state: "detached" });
    body = JSON.parse(sent.at(-1).body); assert.equal(body.description, "Slow cooked"); for (const key of ["price", "estimatedCost", "targetProfitPercent"]) assert(!(key in body), key);
    // A dish being checked shows the new numbers and what is paid meanwhile.
    await card(page, "Curd Rice").getByTitle("Edit cost price").click(); await pay.getByText("Waiting for Bro & Bro").waitFor(); await pay.getByText("you receive ₹48").waitFor(); await shot(page, `${width}-waiting`);
    await page.getByRole("button", { name: "Cancel" }).click(); await page.locator("#edit-menu-form").waitFor({ state: "detached" });
    // The whole menu at once.
    await page.getByRole("button", { name: /Missing costs/ }).click(); const sheet = page.getByRole("dialog");
    await sheet.getByRole("spinbutton", { name: "Making cost of Idli" }).fill("20"); await sheet.getByText("1 not finished").waitFor();
    await sheet.getByRole("spinbutton", { name: "Profit on Idli, %" }).fill("50"); await sheet.getByText("We aim for ₹30").waitFor();
    await sheet.getByRole("tab", { name: /^All/ }).click(); await sheet.getByText("₹54.40, being checked").waitFor(); await noPrice(page, `in the cost sheet at ${width}`); await shot(page, `${width}-sheet`);
    await sheet.getByRole("button", { name: "Send to Bro & Bro" }).click(); await page.getByText("1 dish sent to Bro & Bro").waitFor();
    assert.deepEqual(JSON.parse(sent.at(-1).body), [{ id: 104, estimatedCost: 20, targetProfitPercent: 50 }]);
    // A new dish.
    await page.goto(origin + "/admin/manage-menu"); await pay.getByText("Bro & Bro checks new dishes").waitFor(); await noPrice(page, `on Add item at ${width}`);
    await page.getByPlaceholder("Item name").fill("Lemon Rice"); await pay.getByRole("textbox", { name: "Making cost" }).fill("20");
    await page.locator("form").getByRole("button", { name: /Create/ }).last().click(); await page.getByText("Enter the profit you expect, from 0 to 1000%").waitFor();
    await pay.getByRole("button", { name: /Your profit/ }).click(); await pay.getByRole("textbox", { name: "Your profit" }).fill("100"); await pay.getByText("₹40").waitFor();
    await pay.scrollIntoViewIfNeeded(); await shot(page, `${width}-add`);
    await page.locator("form").getByRole("button", { name: /Create/ }).last().click(); await page.getByText("Your dish is saved").waitFor();
    body = sent.filter(call => call.p === "/menu" && call.method === "POST").at(-1).body; assert(/name="estimatedCost"\r\n\r\n20/.test(body) && /name="targetProfitPercent"\r\n\r\n100/.test(body)); assert(!/name="price"/.test(body));
    // Screens made of prices are closed.
    for (const path of ["/admin/curated-combos", "/admin/combo-opportunities", "/admin/item-recommendations", "/admin/analytics/profitability"]) {
      await page.goto(origin + path); await page.waitForURL(url => url.pathname === "/admin", { timeout: 10000 });
    }
    await context.close();
  }
  console.log("Admin dish pay checks passed");
} finally { await browser.close(); }
