// Settlements: totals, filters, details, failures and who may see it, on phone and laptop. Every figure here is made up.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "settlements"; await mkdir(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" }, r = (n) => Math.round(n * 100) / 100;
const payout = (i, more) => { const collected = 4200 + i * 730.5, charges = r(collected * 0.0199), chargesGst = r(charges * 0.18), refunds = i % 3 ? 0 : 240; return { id: `setl_SAMPLE${i}`, status: "processed", utr: `SAMPLEUTR00${i}`, createdAt: new Date(Date.now() - i * 864e5).toISOString(), complete: true, oldAccount: i > 6, payments: 20 + i, collected, charges, chargesGst, refundCount: refunds ? 1 : 0, refunds, other: 0, amount: r(collected - charges - chargesGst - refunds), ...more }; };
const rows = [payout(0, { status: "created", utr: null, complete: false, payments: 0 }), payout(1, { complete: false, payments: 0, collected: 0, charges: 0, chargesGst: 0, refunds: 0 }), payout(2), payout(3), payout(4, { status: "failed", utr: null, complete: false, payments: 0 }), payout(5), payout(6), payout(7), payout(8), payout(9)];
const lines = Array.from({ length: 26 }, (_, i) => ({ type: i === 3 ? "refund" : "payment", entityId: `pay_S${i}`, method: i % 4 ? "upi" : "card", amount: 240, net: i === 3 ? -240 : 234.36, charges: i === 3 ? 0 : 4.78, chargesGst: i === 3 ? 0 : 0.86, createdAt: new Date(Date.now() - 3 * 864e5 - i * 6e5).toISOString(), orderNumber: i === 5 ? null : `BB-10${i}`, topUp: i === 5, location: i === 5 ? null : i % 2 ? "Sample Towers" : "Sample Tech Park" }));
const browser = await chromium.launch(), person = (role) => ({ id: 1, name: "Sample Owner", phone: "+919000000001", role, token: "fixture-not-a-real-token" });
async function open(role, width, height, data) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", serviceWorkers: "block", hasTouch: width < 900, isMobile: width < 700 }), asked = [];
  await context.addInitScript((user) => localStorage.setItem("user", JSON.stringify(user)), person(role));
  await context.route("https://api.broandbro.in/**", (route) => {
    const request = route.request(), url = new URL(request.url()), give = (json) => route.fulfill({ json, headers });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/me") return give(person(role));
    const rest = url.pathname.split("/api/admin/settlements")[1]; if (rest === undefined) return give([]);
    asked.push(`${request.method()} ${rest}`);
    if (rest === "/check") return give({ ran: true, problem: false });
    return give(rest ? lines : data);
  });
  const page = await context.newPage(); if (role === "SUPER_ADMIN") page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; }); await page.goto(`${origin}/admin/settlements`);
  return { context, page, asked };
}
async function look(page, name) { await page.waitForTimeout(400); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png`, fullPage: true }); }
const base = { connected: true, problem: false, checkedAt: new Date().toISOString(), onTheWay: { payments: 34, amount: 8145 } };
const locations = [["Sample Towers", 21400.2], ["Sample Tech Park", 12880], ["Wallet top-ups", 3000]].map(([name, settled]) => ({ name, settled, payments: 60, charges: 300, chargesGst: 54, refunds: name.endsWith("Towers") ? 240 : 0 }));

try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1100], [1280, 800]]) {
    const { context, page, asked } = await open("SUPER_ADMIN", width, height, { ...base, settlements: rows, locations });
    const main = page.getByTestId("settlements-page"); await main.getByText("Paid to your bank").waitFor(); await page.waitForTimeout(800); await look(page, `${width}-1-all`);
    assert.equal(await main.locator(".stl-list>li").count(), 10); await main.getByText("1 payout is not included yet").waitFor();
    await main.getByRole("button", { name: "1 payout failed. Tap to see." }).click(); assert.equal(await main.locator(".stl-list>li").count(), 1); await main.locator(".stl-row").click(); await main.getByText("The bank didn't accept this payout").waitFor(); await main.getByRole("button", { name: /^All/ }).first().click();
    await main.getByLabel("Search payouts").fill("utr003"); assert.equal(await main.locator(".stl-list>li").count(), 1); await main.locator(".stl-row").click(); await main.getByText("26 entries").waitFor(); assert.equal(await main.locator(".stl-lines li").count(), 20); await main.getByText("Wallet top-up", { exact: true }).waitFor(); await look(page, `${width}-2-details`);
    await main.getByLabel("Location").selectOption("Sample Towers"); await main.getByText("12 entries").waitFor(); await main.getByLabel("Location").selectOption(""); await main.getByRole("button", { name: "Show more (6 left)" }).click(); assert.equal(await main.locator(".stl-lines li").count(), 26);
    const [file] = await Promise.all([page.waitForEvent("download"), main.locator(".stl-more").getByRole("button", { name: "CSV" }).click()]); assert.equal(file.suggestedFilename(), "setl_SAMPLE3.csv");
    await main.getByLabel("Search payouts").fill(""); await main.getByRole("button", { name: "Old account", exact: true }).click(); assert.equal(await main.locator(".stl-list>li").count(), 3); await main.getByText("3 payouts in this period").waitFor();
    await main.getByRole("button", { name: "Check now" }).click(); await page.getByText("Up to date with Razorpay").waitFor(); assert.ok(asked.includes("POST /check"));
    const small = await main.locator("button,input,select").evaluateAll((items) => items.filter((item) => !item.closest(".stl-bars") && item.getBoundingClientRect().height < 43.5).map((item) => item.textContent || item.ariaLabel)); assert.deepEqual(small, [], "Easy to tap");
    await context.close();
  }
  const empty = await open("SUPER_ADMIN", 390, 844, { ...base, problem: true, onTheWay: { payments: 0, amount: 0 }, settlements: [], locations: [] }); await empty.page.getByText("No payouts in this period").waitFor(); await empty.page.getByText("couldn't be read at the last check").waitFor(); await look(empty.page, "390-3-empty"); await empty.context.close();
  const other = await open("ADMIN", 390, 844, {}); await other.page.waitForTimeout(2500); assert.equal(await other.page.getByTestId("settlements-page").count(), 0); assert.deepEqual(other.asked, []); await other.context.close();
  console.log("settlements: ok");
} finally { await browser.close(); }
