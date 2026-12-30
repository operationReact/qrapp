// Food Court Operators with sample data: who runs each food court, invitations, and paying an operator step by step. Nothing leaves the browser.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "/tmp/operators";
mkdirSync(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" }, past = "2026-12-01T00:00:00Z";
const user = { id: 1, name: "Sample", role: "SUPER_ADMIN", locations: [], defaultLocation: null }, browser = await chromium.launch();
const places = () => [{ id: 1, name: "Mindspace", active: false }, { id: 2, name: "Palni Cafeteria, Sample Towers", active: true, operatingModel: "OPERATOR_MANAGED", operatorId: 21, operatorName: "Sample Treats", settlementCycle: "WEEKLY", revisionId: 5, platformCommission: 7, spaceCommission: 10 }, { id: 3, name: "Urban Cafeteria, Sample Towers", active: true, operatingModel: "SELF_OPERATED", revisionId: 6 }, { id: 4, name: "New Tech Park", active: true, operatingModel: null, revisionId: null }];
const invite = { id: 31, locationId: 3, locationName: "Urban Cafeteria, Sample Towers", businessName: "Test Foods", contactName: "Ravi", email: "ravi@example.invalid", phone: "+919000000001", status: "INVITED", inviteExpiresAt: past, online: true, emailStatus: "EMAIL_ACCEPTED", settlementCycle: "WEEKLY" };
const draft = (id, more) => ({ id, operatorId: 21, locationId: 2, operatorName: "Sample Treats", locationName: "Palni Cafeteria, Sample Towers", periodFrom: "2026-12-01", periodTo: "2026-12-07", gatewayCharges: 200, commissionTax: 30, withholding: 0, reconciliationReference: "Week 1", orders: 42, eligibleSales: 10000, customerTax: 500, appCommission: 700, spaceCommission: 1000, approvedPayoutOrders: 0, approvedPayout: 0, reviewAmount: 8070, voidedAt: null, approvedAt: null, payoutState: null, ...more });

for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1280, 860]]) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", timezoneId: "Asia/Kolkata", isMobile: width < 700, hasTouch: width < 700, serviceWorkers: "block" }), sent = [], errors = [], drafts = [draft(11), draft(10, { approvedAt: past, approvedAmount: 5000, payoutState: "CONFIRMED", approvedGatewayCharges: 200 }), draft(9, { voidedAt: past })];
  await context.addInitScript(user => localStorage.setItem("user", JSON.stringify({ ...user, info: user, token: "fixture-not-a-real-token" })), user);
  await context.route(url => url.origin !== origin, async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method(), give = json => route.fulfill({ headers, json });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (!/broandbro/.test(url.hostname)) return route.abort();
    if (method !== "GET") {
      sent.push([method, path.replace("/api/admin/", ""), request.postDataJSON?.() ?? null]); const one = drafts[0], step = path.split("/").at(-1);
      if (step === "approve") Object.assign(one, { approvedAt: past, approvedBy: "Sample", approvedAmount: 8020, approvedGatewayCharges: 200, collectionAdjustment: 50 });
      if (step === "request-payout") one.payoutState = "REQUESTED"; if (step === "record-payout") one.payoutState = "RECORDED"; if (step === "confirm-payout") one.payoutState = "CONFIRMED";
      return give({ id: 11, token: "A".repeat(43) });
    }
    if (path === "/auth/me") return give(user);
    if (path.startsWith("/api/locations")) return give(places());
    if (path.endsWith("operating-models/operators")) return give([{ id: 21, legalName: "Sample Treats", contactName: "Asha", contactPhone: "+919000000002" }, { id: 22, legalName: "Other Kitchen", contactName: null, contactPhone: null }]);
    if (path.endsWith("operating-models/locations")) return give(places());
    if (path.endsWith("/operator-onboarding")) return give([invite]);
    if (path.endsWith("/operator-terms")) return give({ version: 1, body: "1. Sample\nWords", signerName: "Sample Owner", signerTitle: "Director", approvedAt: past, company: { name: "Sample Owner" }, cc: [] });
    if (path.endsWith("/accounts")) return give([{ id: 5, name: "Asha", phone: "+919000000002", role: "ADMIN", active: true }, { id: 6, name: "Kiran", phone: "+919000000003", role: "OPERATOR_STAFF", active: false }]);
    if (path.endsWith("/settlement-drafts")) return give(drafts);
    if (path.endsWith("/lines")) return give([{ orderId: 1, orderNumber: "A-101", eligibleSales: 200, appCommission: 14, spaceCommission: 20, revisionId: 5 }]);
    if (/operator-finance\/drafts/.test(path)) return give({ gateway: { gatewayOrders: 40, matchedOrders: 40, otherOrders: 2, gatewayFees: 200 }, payout: drafts[0].payoutState ? [{ state: drafts[0].payoutState }] : [], beneficiary: [{ onboardingId: 1, accountHolder: "Sample Treats", bankName: "Sample Bank", bankLast4: "4417", ifsc: "SAMP0001234", verifiedAt: past }], audit: [{ action: "RECONCILED", actor: "Sample", createdAt: past }] });
    if (path.endsWith("/refunds")) return give([{ refundId: 71, refundAmount: 120, originalTax: 6, draftId: 10, orderId: 55, locationName: "Palni", operatorName: "Sample Treats", deduction: null, appliedDraftId: null }]);
    if (path.endsWith("/commission-review")) return give([{ locationId: 2, locationName: "Palni Cafeteria, Sample Towers", operatingModel: "OPERATOR_MANAGED", operatorId: 21, operatorName: "Sample Treats", eligibleOrders: 42, excludedOrders: 3, eligibleSales: 10000, appCommission: 700, spaceCommission: 1000 }, { locationId: 3, locationName: "Urban Cafeteria", operatingModel: "SELF_OPERATED", eligibleOrders: 1, excludedOrders: 0, eligibleSales: 500, appCommission: 0, spaceCommission: 0 }]);
    if (path.endsWith("/item-pricing/rates")) return give({ platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18 });
    return give([]);
  });
  const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
  let shot = 0; const look = async name => { await page.waitForTimeout(400); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/op-${width}-${++shot}-${name}.png`, animations: "disabled" }); };
  const tabs = page.getByRole("navigation", { name: "Operator management sections" }), go = name => tabs.getByRole("button", { name, exact: true }).click(), sheet = page.getByRole("dialog"), closed = () => sheet.waitFor({ state: "hidden" });

  await page.goto(`${origin}/admin/operators`); await page.getByText("1 of 3 open food courts run by operators").waitFor(); await page.getByRole("list", { name: "Waiting for you" }).getByText("Test Foods").waitFor(); await look("operators");
  assert.equal(await page.getByRole("combobox").count(), 0, "No food court to choose at the top"); assert.equal(await page.getByText("Select location").count(), 0);
  await page.getByRole("button", { name: /^Sample Treats/ }).last().click(); await page.getByText("Kiran").waitFor(); await look("operator");
  await page.getByRole("button", { name: "Turn off" }).click(); await page.getByText("Asha won't be able to sign in.").waitFor(); await page.getByRole("alertdialog").getByRole("button", { name: "Turn off" }).click(); await page.waitForTimeout(200); assert.match(sent.at(-1)[1], /operators\/21\/accounts\/5$/);

  // Every open food court is there, and says why one can't be chosen.
  await go("Invitations"); await page.getByRole("button", { name: "Invite operator" }).click(); await sheet.getByText("Already run by Sample Treats").waitFor(); await sheet.getByText("Test Foods is already invited").waitFor(); await sheet.getByText("Turned off: Mindspace").waitFor();
  assert.ok(await sheet.getByRole("radio", { name: /Palni/ }).isDisabled()); await look("invite");
  await sheet.getByRole("button", { name: "Send Test Foods's invitation again" }).click(); await page.getByRole("heading", { name: "Send again" }).waitFor(); assert.equal(await sheet.getByLabel("Business name").inputValue(), "Test Foods"); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: "Invite operator" }).click(); await sheet.getByRole("button", { name: "Send invitation" }).click(); await sheet.getByText("Choose the food court.").waitFor(); await sheet.getByRole("button", { name: /Change who runs Palni/ }).click();
  await sheet.getByRole("heading", { name: "Palni Cafeteria, Sample Towers" }).waitFor(); assert.ok(await sheet.getByRole("button", { name: "Save" }).isDisabled(), "Nothing changed yet");
  await sheet.getByRole("radio", { name: /Other Kitchen/ }).check(); await sheet.getByText("Sample Treats stops running Palni Cafeteria, Sample Towers.").waitFor(); await look("change"); await sheet.getByRole("button", { name: "Save" }).click(); await closed();
  assert.deepEqual(sent.at(-1), ["PUT", "operating-models/locations/2", { operatingModel: "OPERATOR_MANAGED", operatorId: 22, settlementCycle: "WEEKLY", expectedRevisionId: 5 }]);
  await go("Invitations"); await page.getByText("The link has expired. Send it again").last().waitFor(); await look("invitations"); await go("Food courts"); await page.getByText("Customers can't order here").waitFor(); await look("food-courts");

  // From a draft to money in their bank. Each step needs its proof, and asks once more.
  await go("Money"); await page.getByText("Check it and approve").last().waitFor(); await look("settlements"); await page.getByRole("button", { name: /Sample Treats.*8,070/ }).click(); await sheet.getByText("Online payments matched").waitFor(); await look("settlement");
  const press = async (name, yes) => { await sheet.getByRole("button", { name, exact: true }).click(); await sheet.getByRole("alertdialog").getByRole("button", { name: yes || name, exact: true }).click(); };
  assert.ok(await sheet.getByRole("button", { name: "Approve settlement" }).isDisabled()); await sheet.getByLabel("Already collected by the operator").fill("50"); await sheet.getByLabel("Approval reference").fill("OK-1"); await sheet.getByRole("checkbox").check(); await press("Approve settlement");
  await sheet.getByText("Approved to pay").waitFor(); assert.deepEqual(sent.at(-1).slice(1), ["operator-finance/drafts/11/approve", { collectionAdjustment: "50", reference: "OK-1", collectionsReconciled: true }]);
  await press("Request payout"); await sheet.getByLabel("Amount transferred").fill("8000"); await sheet.getByText("It must be exactly ₹8,020.").waitFor(); await sheet.getByLabel("UTR of the transfer").fill("UTR1"); assert.ok(await sheet.getByRole("button", { name: "Save transfer" }).isDisabled()); await sheet.getByLabel("Amount transferred").fill("8020"); await sheet.getByLabel("UTR of the transfer").scrollIntoViewIfNeeded(); await look("transfer"); await press("Save transfer", "Yes, save it");
  await sheet.getByRole("heading", { name: "Check your bank statement" }).waitFor(); await sheet.getByLabel("Amount transferred").fill("8020"); await sheet.getByLabel("Bank statement reference").fill("ST-9"); await press("Confirm it's paid", "Yes, it's paid"); await sheet.getByLabel("Step 5 of 5, Paid").waitFor(); assert.deepEqual(sent.at(-1).slice(1), ["operator-finance/drafts/11/confirm-payout", { reference: "ST-9", amount: "8020" }]); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: "New settlement" }).click(); await sheet.getByRole("combobox", { name: /^Operator/ }).selectOption("21"); assert.equal(await sheet.getByRole("combobox", { name: /^Food court/ }).inputValue(), "2", "Their only food court is chosen for you"); await look("new-settlement"); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: "Sales", exact: true }).click(); await page.getByText("₹10,500").waitFor(); await page.getByText("3 orders aren't counted").waitFor(); await look("sales"); await page.getByRole("button", { name: "Refunds", exact: true }).click(); await page.getByRole("button", { name: "Check refund" }).click(); await sheet.getByLabel("GST given back").fill("121"); await sheet.getByText("It can't be more than the refund.").waitFor(); await look("refund"); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: "Charges", exact: true }).click(); await page.getByText("17%", { exact: true }).waitFor(); await look("charges");
  assert.deepEqual(errors, []); await context.close(); console.log(`Food court operators passed: ${width}`);
}
await browser.close();
