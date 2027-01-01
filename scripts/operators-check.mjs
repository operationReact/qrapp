// Food Court Operators and their payouts with sample data: linking, unlinking, removing, and paying an operator step by step. Nothing leaves the browser.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "/tmp/operators";
mkdirSync(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" }, past = "2026-12-01T00:00:00Z";
const user = { id: 1, name: "Sample", role: "SUPER_ADMIN", locations: [], defaultLocation: null }, browser = await chromium.launch();
const places = () => [{ id: 1, name: "Mindspace", active: false }, { id: 2, name: "Palni Cafeteria, Sample Towers", active: true, operatingModel: "OPERATOR_MANAGED", operatorId: 21, operatorName: "Sample Treats", settlementCycle: "WEEKLY", revisionId: 5, platformCommission: 7, spaceCommission: 10 }, { id: 3, name: "Urban Cafeteria, Sample Towers", active: true, operatingModel: "SELF_OPERATED", revisionId: 6 }, { id: 4, name: "New Tech Park", active: true, operatingModel: null, revisionId: null }];
const invite = { id: 31, locationId: 3, locationName: "Urban Cafeteria, Sample Towers", businessName: "Test Foods", contactName: "Ravi", email: "ravi@example.invalid", phone: "+919000000001", status: "INVITED", inviteExpiresAt: "2099-12-01T00:00:00Z", online: true, emailStatus: "EMAIL_ACCEPTED", settlementCycle: "WEEKLY" };
const joined = { id: 32, locationId: 2, locationName: "Palni Cafeteria, Sample Towers", operatorId: 21, businessName: "Sample Treats", legalName: "Sample Treats", contactName: "Asha", phone: "+919000000002", email: "asha@example.invalid", status: "ACTIVE", online: true, signedAt: past, signerName: "Asha", bankLast4: "4417", bankName: "Sample Bank", accountHolder: "Sample Treats", ifsc: "SAMP0001234", bankVerifiedAt: past };
const signed = { ...joined, id: 33, operatorId: null, locationId: 4, locationName: "New Tech Park", businessName: "Hot Meals", legalName: "Hot Meals", status: "SUBMITTED", bankVerifiedAt: null };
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
      if (step === "approve" && /finance/.test(path)) Object.assign(one, { approvedAt: past, approvedBy: "Sample", approvedAmount: 8020, approvedGatewayCharges: 200, collectionAdjustment: 50 });
      if (step === "request-payout") one.payoutState = "REQUESTED"; if (step === "record-payout") one.payoutState = "RECORDED"; if (step === "confirm-payout") one.payoutState = "CONFIRMED";
      if (path.endsWith("/remove")) return give({ deleted: true });
      return give({ id: 11, token: "A".repeat(43) });
    }
    if (path === "/auth/me") return give(user);
    if (path.startsWith("/api/locations")) return give(places());
    if (path.endsWith("operating-models/operators")) return give([{ id: 21, legalName: "Sample Treats", contactName: "Asha", contactPhone: "+919000000002", hasRecords: true }, { id: 22, legalName: "Other Kitchen", contactName: null, contactPhone: null, hasRecords: false }, { id: 23, legalName: "Old Kitchen", removedAt: past, hasRecords: true }]);
    if (path.endsWith("operating-models/locations")) return give(places());
    if (path.endsWith("/operator-onboarding")) return give([invite, joined, signed]);
    if (path.endsWith("/operator-terms")) return give({ version: 1, body: "1. Sample\n- Realistic Making Cost: words", signerName: "Sample Owner", signerTitle: "Director", approvedAt: past, company: { name: "Sample Owner" }, cc: [] });
    if (path.endsWith("/accounts")) return give([{ id: 5, name: "Asha", phone: "+919000000002", role: "ADMIN", active: true, switchedOn: true }, { id: 6, name: "Kiran", phone: "+919000000003", role: "OPERATOR_STAFF", active: false, switchedOn: false }]);
    if (path.endsWith("/settlement-drafts")) return give(drafts);
    if (path.endsWith("/lines")) return give([{ orderId: 1, orderNumber: "A-101", eligibleSales: 200, appCommission: 14, spaceCommission: 20, revisionId: 5 }]);
    if (/operator-finance\/drafts/.test(path)) return give({ gateway: { gatewayOrders: 40, matchedOrders: 40, otherOrders: 2, gatewayFees: 200 }, payout: drafts[0].payoutState ? [{ state: drafts[0].payoutState }] : [], beneficiary: [{ onboardingId: 1, accountHolder: "Sample Treats", bankName: "Sample Bank", bankLast4: "4417", ifsc: "SAMP0001234", verifiedAt: past }], audit: [{ action: "RECONCILED", actor: "Sample", createdAt: past }] });
    if (path === "/api/admin/settlements") return give({ connected: true, problem: false, checkedAt: past, onTheWay: { payments: 0, amount: 0 }, settlements: [], locations: [] });
    if (path.endsWith("/refunds")) return give([{ refundId: 71, operatorId: 21, refundAmount: 120, originalTax: 6, draftId: 10, orderId: 55, locationName: "Palni", operatorName: "Sample Treats", deduction: null, appliedDraftId: null }]);
    if (path.endsWith("/item-pricing/rates")) return give({ platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18 });
    return give([]);
  });
  const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
  let shot = 0; const look = async name => { await page.waitForTimeout(400); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/op-${width}-${++shot}-${name}.png`, animations: "disabled" }); };
  const sheet = page.getByRole("dialog"), closed = () => sheet.waitFor({ state: "hidden" }), tap = (name, exact = true) => page.getByRole("button", { name, exact }).click(), save = name => sheet.getByRole("button", { name, exact: true }).click();
  const tall = async where => assert.deepEqual(await page.locator(".fco").locator("button,input,select").evaluateAll(items => items.filter(item => item.offsetParent && item.getBoundingClientRect().height < 35.5).map(item => item.textContent || item.ariaLabel)), [], `${where}: easy to tap`);

  await page.goto(`${origin}/admin/operators`); await page.getByText("Hot Meals signed. Check and approve").waitFor(); await tall("Operators"); await look("operators");
  assert.equal(await page.getByRole("combobox").count(), 0, "No food court to choose at the top"); assert.equal(await page.getByText("Select location").count(), 0);
  await page.getByRole("button", { name: /^Removed/ }).click(); await page.getByText("Old Kitchen").waitFor(); assert.equal(await page.getByText("Other Kitchen").count(), 0); await page.getByRole("button", { name: /^All/ }).click(); await page.getByLabel("Search operators").fill("urban"); assert.equal(await page.locator("button.fco-row").count(), 2, "Bro & Bro, and the one joining"); await page.getByLabel("Search operators").fill("");
  // What an operator who signed gave us, and the answer.
  await page.getByRole("button", { name: /Waiting for you/ }).click(); await page.getByRole("button", { name: "Check and approve" }).click(); assert.ok(await sheet.getByRole("button", { name: "Approve", exact: true }).isDisabled()); await sheet.getByRole("checkbox").nth(0).click(); await sheet.getByRole("checkbox").nth(1).click(); await look("approve"); await save("Approve"); await closed();
  assert.deepEqual(sent.slice(-3, -1).map(row => row[1]), ["operator-onboarding/33/bank/verify", "operator-onboarding/33/approve"]); await tap("Back");
  // One operator: logins, food courts, and what each change does.
  await page.getByRole("button", { name: /Sample Treats/ }).last().click(); await page.getByText("Kiran").waitFor(); await page.getByText("₹8,070.00 to pay").waitFor(); await tall("Operator"); await look("operator"); await page.screenshot({ path: `${out}/op-${width}-operator-all.png`, fullPage: true });
  await page.getByRole("switch", { name: "Asha can sign in" }).click(); await page.waitForTimeout(200); assert.match(sent.at(-1)[1], /operators\/21\/accounts\/5$/);
  await tap("Unlink"); await sheet.getByText("Bro & Bro is the operator of Palni Cafeteria, Sample Towers again.").waitFor(); await sheet.getByText("₹8,070.00 you owe Sample Treats stays in Settlements.").waitFor(); await look("unlink"); await save("Unlink Sample Treats"); await closed();
  assert.deepEqual(sent.at(-1), ["PUT", "operating-models/locations/2", { operatingModel: "SELF_OPERATED", operatorId: null, settlementCycle: null, expectedRevisionId: 5 }]);
  await tap("Change operator"); assert.ok(await sheet.getByRole("button", { name: "Save" }).isDisabled(), "Nothing changed yet"); await sheet.getByRole("radio", { name: /Other Kitchen/ }).click(); await sheet.getByText("Other Kitchen can sign in and run Palni Cafeteria, Sample Towers.").waitFor(); await save("Save"); await closed();
  assert.deepEqual(sent.at(-1), ["PUT", "operating-models/locations/2", { operatingModel: "OPERATOR_MANAGED", operatorId: 22, settlementCycle: "DAILY", expectedRevisionId: 5 }]);
  await tap("Link another"); await sheet.getByRole("radio", { name: /Urban/ }).click(); await sheet.getByText("The invitation to Test Foods is cancelled.").waitFor(); await look("link"); await page.keyboard.press("Escape"); await closed();
  await tap("Edit"); await sheet.getByLabel("Contact person").fill("Asha S"); await save("Save"); await closed(); assert.deepEqual(sent.at(-1), ["PATCH", "operating-models/operators/21", { legalName: "Sample Treats", contactName: "Asha S", contactPhone: "+919000000002" }]);
  await tap("Add login"); await sheet.getByLabel("Name").fill("Ravi"); await sheet.getByLabel("WhatsApp number").fill("9876543210"); await sheet.getByLabel("Temporary password").fill("short"); assert.ok(await sheet.getByRole("button", { name: "Add login" }).isDisabled()); await look("login"); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: /Business and bank/ }).click(); await sheet.getByText("Replace bank account").waitFor(); await look("bank"); await page.keyboard.press("Escape"); await closed();
  await tap("Remove operator"); await sheet.getByText(/so those, payouts and the agreement are kept/).waitFor(); await sheet.getByRole("checkbox").click(); assert.ok(await sheet.getByRole("button", { name: "Remove operator" }).isDisabled(), "Someone must run their food court"); await sheet.getByRole("radio", { name: /^Bro & Bro/ }).click(); await look("remove"); await save("Remove operator"); await closed();
  assert.deepEqual(sent.at(-1), ["POST", "operating-models/operators/21/remove", { next: [{ locationId: 2, operatorId: null }] }]);
  await page.getByRole("button", { name: /Other Kitchen/ }).click(); await tap("Remove operator"); await sheet.getByRole("button", { name: "Delete completely" }).waitFor(); await page.keyboard.press("Escape"); await closed(); await page.goBack();

  // Bro & Bro is the operator wherever there is no other one. It can't be edited or removed, and someone joining is named.
  await page.getByRole("button", { name: /^Bro & Bro/ }).click(); await page.getByText("Runs every food court without another operator").waitFor(); assert.equal(await page.getByRole("button", { name: /Remove|Edit|Add login/ }).count(), 0); await tall("Default operator"); await look("default-operator");
  await page.getByRole("button", { name: /^Urban Cafeteria/ }).click(); await sheet.getByText("Test Foods is joining", { exact: true }).waitFor(); assert.ok(await sheet.getByRole("radio", { name: /^Bro & Bro Default operator, runs it now/ }).isChecked()); await look("who-runs-it"); await page.keyboard.press("Escape"); await closed(); await tap("Back");

  // Every food court, and the charges behind the settings button.
  await page.getByRole("button", { name: /^Food courts/ }).click(); await page.getByText("Customers can't order here").waitFor(); await tall("Food courts"); await look("food-courts");
  await tap("Agreement and charges"); await look("settings"); await sheet.getByRole("button", { name: /^Charges/ }).click(); await page.getByText("17%", { exact: true }).waitFor(); await look("charges"); await page.keyboard.press("Escape"); await closed();
  await tap("Invite"); await sheet.getByText("No food court is free").waitFor(); await look("invite"); await page.keyboard.press("Escape"); await closed();

  // From a payout to money in their bank. Each step needs its proof, and asks once more.
  await page.goto(`${origin}/admin/settlements`); await tap("To operators"); await page.getByLabel("To pay operators").getByText("₹8,070.00").waitFor(); await tall("Payouts"); await look("payouts"); await page.getByRole("button", { name: /Sample Treats.*8,070/ }).click(); await sheet.getByText("Online payments matched").waitFor(); await look("payout");
  const press = async (name, yes) => { await sheet.getByRole("button", { name, exact: true }).click(); await sheet.getByRole("alertdialog").getByRole("button", { name: yes || name, exact: true }).click(); };
  assert.ok(await sheet.getByRole("button", { name: "Approve payout" }).isDisabled()); await sheet.getByLabel("Already collected by the operator").fill("50"); await sheet.getByLabel("Approval reference").fill("OK-1"); await sheet.getByRole("checkbox").click(); await press("Approve payout");
  await sheet.getByText("Approved to pay").waitFor(); assert.deepEqual(sent.at(-1).slice(1), ["operator-finance/drafts/11/approve", { collectionAdjustment: "50", reference: "OK-1", collectionsReconciled: true }]);
  await press("I am transferring it now", "Yes, start"); await sheet.getByLabel("Amount transferred").fill("8000"); await sheet.getByText("It must be exactly ₹8,020.00.").waitFor(); await sheet.getByLabel("UTR of the transfer").fill("UTR1"); assert.ok(await sheet.getByRole("button", { name: "Save transfer" }).isDisabled()); await sheet.getByLabel("Amount transferred").fill("8020"); await sheet.getByLabel("UTR of the transfer").scrollIntoViewIfNeeded(); await look("transfer"); await press("Save transfer", "Yes, save it");
  await sheet.getByLabel("Bank statement reference").fill("ST-9"); await sheet.getByLabel("Amount transferred").fill("8020"); await press("Confirm it is paid", "Yes, it's paid"); await sheet.getByLabel("Step 5 of 5, Paid").waitFor(); assert.deepEqual(sent.at(-1).slice(1), ["operator-finance/drafts/11/confirm-payout", { reference: "ST-9", amount: "8020" }]); await page.keyboard.press("Escape"); await closed();
  await tap("New payout"); await sheet.getByRole("radio", { name: /Sample Treats/ }).click(); assert.equal(await sheet.getByRole("button", { name: /^Palni/ }).getAttribute("aria-pressed"), "true", "Their only food court is chosen for you"); await look("new-payout"); await page.keyboard.press("Escape"); await closed();
  await page.getByRole("button", { name: /Refunded after we paid them/ }).click(); await sheet.getByLabel("GST given back").fill("121"); await sheet.getByText("It can't be more than the refund.").waitFor(); await look("refund"); await page.keyboard.press("Escape"); await closed();
  assert.deepEqual(errors, []); await context.close(); console.log(`Food court operators passed: ${width}`);
}
await browser.close();
