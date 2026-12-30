// A food court operator's way in, from the invitation link to signed and approved, on phones and laptops.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const token = "A".repeat(43), headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const inked = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#fff"/><path d="M20 130C90 20 130 20 120 110S190 60 220 110s60-50 90 0 80-60 260-30" fill="none" stroke="#1b2f8f" stroke-width="7"/></svg>`)}`;
const terms = Array.from({ length: 14 }, (_, n) => `${n + 1}. Sample clause\nThis is sample wording that stands in for the real agreement. It runs for a few lines so that the page has a realistic length.\n- First sample point\n- Second sample point`).join("\n\n") + "\n\n15. Party orders: extra business for you\nSample wording.\n\n16. Extra income from Bro & Bro products\nSample wording.";
const invitation = more => ({ signed: false, locationName: "Sample Towers", businessName: "Sample Food Services", contactName: "Ravi Sample", phone: "+910000000021", email: "ravi@example.invalid", terms, offerHash: "h".repeat(64), settlementCycle: "DAILY", reviewNote: null, bankEnding: null, companySigner: { name: "Sample Owner", title: "Director", signature: inked, signedAt: "2026-12-29T10:00:00Z" }, details: { legalName: "Sample Foods Pvt Ltd" }, ...more });
const asked = [{ id: 1, part: 1, heading: "2. Sample clause", oldText: "Sample wording stands here.\n- First sample point", want: "Give us 45 days.", why: "Our suppliers need time.", status: "SENT", newText: null, reply: null }, { id: 2, part: null, heading: null, oldText: null, want: "Close on Sundays.", why: null, status: "SENT", newText: null, reply: null }];
const browser = await chromium.launch({ headless: true });

async function visit(width, height, data, mode = "apply") {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, locale: "en-IN", serviceWorkers: "block" }), sent = [];
  await context.route("https://api.broandbro.in/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (/operator-onboarding\/(open|activation)$/.test(path)) return route.fulfill(data ? { json: data, headers } : { status: 409, json: { message: "ask_for_new_link" }, headers });
    if (/\/details$/.test(path)) {
      const body = route.request().postDataJSON(); sent.push(["details", body]);
      return body.city === "Refused" ? route.fulfill({ status: 400, json: { message: "check_details", fields: { city: "letters" } }, headers }) : route.fulfill({ json: { businessAddress: "saved" }, headers });
    }
    if (/\/(suggest|withdraw)$/.test(path)) { sent.push([path.split("/").at(-1), route.request().postDataJSON()]); return route.fulfill({ json: path.endsWith("suggest") ? { ...data, waiting: true, suggestions: asked } : data, headers }); }
    if (/\/(code|sign|activate)$/.test(path)) {
      const body = route.request().postDataJSON(); sent.push([path.split("/").at(-1), body]);
      return body.code === "111111" ? route.fulfill({ status: 400, json: { message: "invalid_otp" }, headers }) : route.fulfill({ json: { signed: true }, headers });
    }
    return route.fulfill({ json: [], headers });
  });
  const page = await context.newPage();
  page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
  await page.goto(`${origin}/operator-onboarding#mode=${mode}&token=${token}`);
  const look = async name => { await page.waitForTimeout(900); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${name}: sideways scrolling`); await page.screenshot({ path: `${out}/${width}-${name}.png`, animations: "disabled" }); };
  return { context, page, sent, look, main: page.locator(".po-foot .po-main") };
}
const quiet = async page => assert.doesNotMatch(await page.locator("body").innerText(), /\b(7|10|17|18)%|commission/i, "Our own rates must never reach the operator");

try {
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [820, 1180], [1280, 800], [1440, 900]]) {
    const { context, page, sent, look, main } = await visit(width, height, invitation());
    // Straight to the agreement: no welcome page and nothing about how they are paid before it.
    await page.getByRole("heading", { name: "Welcome, Ravi." }).waitFor(); await page.getByText("Step 1 of 4, your agreement").waitFor(); await page.getByText("The menu and the selling prices").waitFor();
    assert.ok(!page.url().includes(token), "The private link must leave the address bar"); await quiet(page);
    if (width === 390) { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/390-0-arriving.png` }); }
    await page.waitForTimeout(2200); assert.match(await page.locator(".ps").innerHTML(), /Sample Foods/); await look("1-agreement");
    const button = await main.boundingBox(); assert.ok(button.y + button.height <= height, "The button is in reach without scrolling");
    const company = page.locator(".po-signed"); await company.scrollIntoViewIfNeeded(); await company.getByText("BRO&BRO HOSPITALITY LLP").waitFor(); await company.getByText("29 December 2026").waitFor(); await page.locator(".po-signed.is-seen").waitFor(); await page.waitForTimeout(1500); await look("2-our-signature");
    await main.click(); await page.getByRole("heading", { name: "Your business" }).waitFor(); await page.waitForTimeout(1200); assert.equal(await page.getByRole("radio", { name: "Private limited" }).getAttribute("aria-checked"), "true", "Read from the registered name"); await look("3-business");
    // Everything to correct is said at once, in red, and beside the button.
    await main.click(); await page.getByRole("button", { name: /things to correct/ }).waitFor(); for (const text of ["Enter the building and street.", "Enter the PIN code.", "Enter the city.", "Choose the state.", "Enter the number, or choose Not yet.", "Enter the GSTIN, or choose Not registered."]) await page.getByText(text, { exact: true }).waitFor();
    assert.equal(await page.locator(".po-bad").first().evaluate(item => getComputedStyle(item).color), "rgb(192, 13, 47)", "A mistake never looks like a hint"); assert.equal(sent.length, 0); await look("3-business-wrong");
    await page.getByLabel("Building and street").fill("14, Sample Road"); await page.getByLabel("PIN code").fill("5000 81"); await page.locator("#po-city").fill("Refused");
    await page.locator("#po-fssai").fill("546949946464"); await page.locator("#po-gstin").fill("j77727288w8282"); await main.click(); await page.getByText("An FSSAI number has 14 digits. This one has 12.").waitFor(); await page.getByText("A GSTIN has 15 characters. This one has 14.").waitFor(); await look("3-business-numbers");
    await page.locator("#po-fssai").fill("12345678901234"); await page.locator("#po-gstin").fill("36abcde1234f1z5"); await page.getByText("Telangana, PAN ABCDE1234F").waitFor(); assert.equal(await page.locator("#po-state").inputValue(), "Telangana", "Filled in from the GSTIN");
    await main.click(); await page.getByText("Use English letters and numbers here.").waitFor(); await page.locator("#po-city").fill("Hyderabad"); await page.locator("#po-gstin").blur(); await page.locator(".oj-ask").last().scrollIntoViewIfNeeded(); await look("3-business-ready"); await page.evaluate(() => scrollTo(0, 0)); await page.locator(".oj-card").scrollIntoViewIfNeeded(); await look("3-business-card");
    await main.click(); await page.getByRole("heading", { name: "Your bank account" }).waitFor();
    assert.deepEqual(sent.at(-1), ["details", { token, legalName: "Sample Foods Pvt Ltd", tradeName: "", businessType: "PRIVATE_LIMITED", addressLine: "14, Sample Road", city: "Hyderabad", state: "Telangana", pincode: "500081", fssai: "12345678901234", gstin: "36ABCDE1234F1Z5" }]);
    assert.equal(await page.locator("#po-accountHolder").inputValue(), "Sample Foods Pvt Ltd"); await page.locator("#po-accountNumber").fill("0000 0012 3456"); await page.locator("#po-confirmAccountNumber").fill("000000123455"); await page.locator("#po-ifsc").fill("hdfc0123456"); assert.equal(await page.locator("#po-bankName").inputValue(), "HDFC Bank");
    await main.click(); await page.getByText("The two account numbers don't match.").waitFor(); await page.locator("#po-confirmAccountNumber").fill("000000123456"); await page.getByText("Both match").waitFor(); await look("5-bank");
    await main.click(); await page.getByRole("heading", { name: "Sign the agreement" }).waitFor();
    await main.click(); await page.getByText("Enter your role in the business.").waitFor();
    await page.locator("#po-acceptedTitle").fill("Owner"); await page.getByRole("button", { name: "Use my typed name" }).click(); await page.locator("#po-accepted").check(); await look("6-sign");
    assert.ok(sent.every(([path]) => path === "details")); await main.click();
    const box = page.getByRole("dialog"); await box.getByText(/number ending 21/).waitFor(); await look("7-code");
    await box.getByLabel("6-digit code").fill("111111"); await box.getByRole("button", { name: "Confirm and sign" }).click(); await box.getByText(/That code isn't right/).waitFor();
    await box.getByLabel("6-digit code").fill("123456"); await box.getByRole("button", { name: "Confirm and sign" }).click();
    await page.getByRole("heading", { name: "Congratulations, Ravi. We’re partners." }).waitFor(); await page.waitForTimeout(4400); await look("8-signed");
    const [, body] = sent.at(-1);
    assert.deepEqual([sent.map(([path]) => path), body.token, body.businessType, body.accountNumber, body.ifsc, body.accepted, body.offerHash], [["details", "details", "code", "sign", "sign"], token, "PRIVATE_LIMITED", "000000123456", "HDFC0123456", true, "h".repeat(64)]);
    assert.deepEqual([body.businessAddress, body.gstin, "hasGst" in body], ["14, Sample Road, Hyderabad, Telangana 500081", "36ABCDE1234F1Z5", false]);
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes("000000123456"), "Bank details are never kept on the phone");
    await context.close();
  }
  { // Asked to correct something: straight to the details, and the bank account already given is kept.
    const { context, page, sent, look, main } = await visit(390, 844, invitation({ reviewNote: "The address doesn't match your GST record.", bankEnding: "3456", details: { legalName: "Sample Food Services", businessType: "LLP", addressLine: "Old address", city: "Hyderabad", state: "Telangana", pincode: "500081" } }));
    await page.getByRole("heading", { name: "Your business" }).waitFor(); await page.getByText("The address doesn't match your GST record.").waitFor(); await page.locator("#po-addressLine").fill("New address"); await page.getByText("You need one before you open.").waitFor(); await look("correct");
    await main.click(); await page.getByText("We have your account ending").waitFor(); await main.click(); await page.getByRole("heading", { name: "Sign the agreement" }).waitFor();
    await page.locator("#po-acceptedTitle").fill("Owner"); await page.getByRole("button", { name: "Use my typed name" }).click(); await page.locator("#po-accepted").check(); await main.click();
    await page.getByLabel("6-digit code").fill("123456"); await page.getByRole("button", { name: "Confirm and sign" }).click(); await page.getByRole("heading", { name: /We’re partners/ }).waitFor();
    assert.deepEqual([sent.at(-1)[1].businessAddress, sent.at(-1)[1].accountNumber], ["New address, Hyderabad, Telangana 500081", ""]); await context.close();
  }
  { // What they typed is still there after the page is closed, and nothing but the choice is left for someone without licences.
    const { context, page, sent, main } = await visit(390, 844, invitation()); await main.click(); await page.getByLabel("Building and street").fill("9, Sample Street"); await page.waitForTimeout(200);
    await page.goto("about:blank"); await page.goto(`${origin}/operator-onboarding#mode=apply&token=${token}`); await main.click(); assert.equal(await page.getByLabel("Building and street").inputValue(), "9, Sample Street");
    await page.locator("#po-pincode").fill("500081"); await page.locator("#po-city").fill("Hyderabad"); await page.locator("#po-state").selectOption("Telangana"); await page.getByRole("radio", { name: "Not yet" }).click(); await page.getByRole("radio", { name: "Not registered" }).click(); await main.click(); await page.getByRole("heading", { name: "Your bank account" }).waitFor();
    assert.deepEqual([sent.at(-1)[1].fssai, sent.at(-1)[1].gstin], ["", ""]); await context.close();
  }
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) { // They ask for changes, and we reply before anyone signs.
    let { context, page, sent, look, main } = await visit(width, height, invitation()); const box = page.getByRole("dialog"), press = name => page.getByRole("button", { name, exact: true }).click();
    await page.getByText("Want something different?").waitFor(); assert.equal(await page.getByRole("button", { name: /^Suggest a change to/ }).count(), 16);
    await press("Suggest a change to 2. Sample clause"); await box.getByText("What it says now").first().waitFor(); await box.getByLabel("What would you like instead?").fill(asked[0].want); await box.getByLabel("Why? (optional)").fill(asked[0].why); await look("s1-ask"); await box.getByRole("button", { name: "Add suggestion" }).click();
    await page.getByText("Your suggestion", { exact: true }).scrollIntoViewIfNeeded(); await look("s2-marked"); await press("Something missing? Suggest a new point"); await box.getByLabel("What should it say?").fill("Sundays"); await box.getByRole("button", { name: "Add suggestion" }).click();
    await page.goto("about:blank"); await page.goto(`${origin}/operator-onboarding#mode=apply&token=${token}`); await press("Check 2 suggestions"); await page.getByRole("heading", { name: "Your suggestions" }).waitFor(); // Still there after closing the page.
    await page.getByRole("button", { name: "Edit", exact: true }).nth(1).click(); await box.getByLabel("What should it say?").fill(asked[1].want); await box.getByRole("button", { name: "Save", exact: true }).click(); await look("s3-review"); assert.equal(sent.length, 0);
    await main.click(); await page.getByRole("heading", { name: "We’ve got your suggestions" }).waitFor(); await look("s4-waiting");
    assert.deepEqual(sent, [["suggest", { token, offerHash: "h".repeat(64), items: [{ part: 1, want: asked[0].want, why: asked[0].why }, { part: null, want: asked[1].want, why: null }] }]]); assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("operator-suggestions")).length), 0);
    await press("Sign it as it is instead"); await page.getByText("Want something different?").waitFor(); assert.equal(sent.at(-1)[0], "withdraw"); await main.click(); await page.getByRole("heading", { name: "Your business" }).waitFor(); await context.close();
    const changed = "Sample wording stands here for 45 days.\n- First sample point"; ({ context, page, sent, look, main } = await visit(width, height, invitation({ terms: `1. Sample clause\nWords.\n\n2. Sample clause\n${changed}`, suggestions: [{ ...asked[0], status: "AGREED", newText: changed }, { ...asked[1], status: "KEPT", reply: "The office is open on Sundays." }] })));
    await page.getByText("We've replied to your 2 suggestions").waitFor(); await page.getByText("The office is open on Sundays.").waitFor(); assert.equal(await page.getByText("Updated", { exact: true }).count(), 1); await look("s5-reply"); await main.click(); await page.getByRole("heading", { name: "Your business" }).waitFor(); await context.close();
  }
  { const { context, page, look } = await visit(390, 844, null); await page.getByText("This link is from before online signing.").waitFor(); await look("old-link"); await context.close(); }
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    const { context, page, sent, look, main } = await visit(width, height, { signedOnline: true, legalName: "Sample Food Services", contactName: "Ravi Sample", phone: "+910000000021", locationName: "Sample Towers" }, "activate");
    await page.getByRole("heading", { name: "You’re approved, Ravi." }).waitFor(); await quiet(page);
    await page.locator("#po-password").fill("short"); await main.click(); await page.getByText("Use at least 12 characters.").last().waitFor();
    await page.locator("#po-password").fill("fixture-password-123"); await page.locator("#po-again").fill("other"); await main.click(); await page.getByText("The two passwords don't match.").waitFor(); await look("9-password");
    await page.locator("#po-again").fill("fixture-password-123"); await main.click(); await page.getByRole("heading", { name: "You’re all set." }).waitFor(); await look("9-ready");
    assert.deepEqual(sent, [["activate", { token, password: "fixture-password-123", accepted: true, agreementHash: null }]]); assert.equal(await page.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/login"); await context.close();
  }
  { // Signed on paper before online signing: they still read it and accept.
    const { context, page, sent, main } = await visit(390, 844, { signedOnline: false, legalName: "Sample", contactName: "Ravi", phone: "+910000000021", locationName: "Sample Towers", platformCommission: 5, spaceCommission: 8, settlementCycle: "DAILY", agreementReference: "TEST-1" }, "activate");
    await page.getByText("TEST-1").waitFor(); assert.doesNotMatch(await page.locator("body").innerText(), /platform fee|revenue share|\d%/i);
    await page.locator("#po-password").fill("fixture-password-123"); await page.locator("#po-again").fill("fixture-password-123"); await main.click(); await page.getByText("Tick the box to continue.").waitFor(); assert.equal(sent.length, 0);
    await page.getByRole("checkbox").check(); await main.click(); await page.getByRole("heading", { name: "You’re all set." }).waitFor(); await context.close();
  }
  // The super admin's side.
  const person = { id: 1, name: "Sample Owner", role: "SUPER_ADMIN", phone: "+910000000001", isSuperUser: true }, soon = "2027-06-01T00:00:00Z";
  const row = (id, status, more) => ({ id, locationId: id, locationName: `Sample Towers ${id}`, businessName: `Food Business ${id}`, contactName: "Ravi Sample", email: "ravi@example.invalid", phone: "+919876543210", status, online: true, emailStatus: "EMAIL_ACCEPTED", inviteExpiresAt: soon, activationExpiresAt: soon, platformCommission: 7, spaceCommission: 10, settlementCycle: "DAILY", cc: "accounts@example.invalid", ...more });
  const signed = { legalName: "Sample Food Services LLP", businessType: "LLP", businessAddress: "14, Sample Road, Hyderabad", fssai: "12345678901234", signerName: "Ravi Sample", signerTitle: "Owner", signedAt: "2026-12-29T09:00:00Z", accountHolder: "Sample Food Services", bankName: "Sample Bank", bankLast4: "3456", ifsc: "TEST0123456" };
  for (const [width, height] of [[320, 640], [390, 844], [1280, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, reducedMotion: "reduce", locale: "en-IN", serviceWorkers: "block" }), sent = [], drawn = [];
    let agreement = { company: { name: "Sample Director", title: "Director", signature: inked }, cc: ["accounts@example.invalid"] };
    const rows = [row(2, "INVITED"), row(3, "INVITED", { openedAt: "2026-12-29T08:00:00Z" }), row(4, "SUBMITTED", signed), row(5, "CHANGES_REQUIRED", { reviewNote: "Correct the address" }), row(6, "APPROVED", { ...signed, bankVerifiedAt: soon }), row(7, "ACTIVE", { ...signed, operatorId: 1, bankVerifiedAt: soon, activatedAt: "2026-12-28T08:00:00Z" }), row(8, "INVITED", { emailStatus: "EMAIL_REJECTED" }), row(9, "REVOKED"), row(10, "INVITED", { suggestionsAt: "2026-12-29T08:00:00Z", openedAt: "2026-12-29T07:00:00Z" })];
    let replies = asked;
    await context.addInitScript(user => { localStorage.setItem("user", JSON.stringify({ ...user, token: "fixture-not-a-real-token", info: user })); }, person);
    await context.route("https://api.broandbro.in/**", route => {
      const request = route.request(), path = new URL(request.url()).pathname, give = (json, status = 200) => route.fulfill({ json, status, headers }), post = request.method() === "POST";
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (/operator-onboarding\/\d+\/art$/.test(path)) { if (post) drawn.push([path.split("/").at(-2), (request.postDataBuffer()?.toString("latin1").match(/GIF89a/g) || []).length, /v1\|Sample Food Services/.test(request.postDataBuffer()?.toString("latin1") || "")]); return give({ madeFrom: path.includes("/8/") ? "v1|Food Business 8" : "" }); }
      if (post) sent.push([path.replace("/api/admin/", ""), request.postDataJSON()]);
      if (path === "/auth/me") return give(person);
      if (path === "/api/admin/operator-terms") { if (post) { const body = request.postDataJSON(); agreement = { ...agreement, version: 1, body: body.body, signerName: "Sample Director", signerTitle: "Director", signature: inked, approvedAt: "2026-12-29T09:00:00Z" }; } return give(agreement); }
      if (path === "/api/admin/operating-models/locations") return give([{ id: 1, name: "Sample Towers 1", active: true, operatingModel: "SELF_OPERATED" }, { id: 7, name: "Sample Towers 7", active: true, operatingModel: "OPERATOR_MANAGED", operatorId: 1, operatorName: "Sample" }]);
      if (path === "/api/admin/operating-models/operators") return give([{ id: 1, legalName: "Live Kitchen", contactName: "Ravi Sample", contactPhone: "+919876543210", hasRecords: true }]);
      if (path === "/api/admin/operator-onboarding") { if (post) { rows.unshift(row(1, "INVITED")); return give({ id: 1, token }); } return give(rows); }
      if (path === "/api/admin/operator-onboarding/4/bank/verify") { rows.find(item => item.id === 4).bankVerifiedAt = soon; return give({}); }
      if (path === "/api/admin/operator-onboarding/8/email") return give({ message: "Email provider rejected the send." }, 503);
      if (path === "/api/admin/operator-onboarding/10/suggestions") { if (!post) return give(replies); replies = [{ ...asked[0], status: "AGREED", newText: "Sample wording stands here for 45 days.\n- First sample point" }, { ...asked[1], status: "KEPT", reply: "It is open on Sundays." }]; Object.assign(rows.find(item => item.id === 10), { suggestionsAt: null, openedAt: null, answeredAt: soon, tailored: true }); return give({ id: 10, token }); }
      if (/operator-onboarding\/\d+\/(approve|reissue|request-changes)$/.test(path)) return give({ id: Number(path.split("/").at(-2)), token, activation: path.endsWith("approve") });
      return give([]);
    });
    const page = await context.newPage(); page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
    const look = async name => { await page.waitForTimeout(500); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${name}: sideways scrolling`); await page.screenshot({ path: `${out}/admin-${width}-${name}.png`, animations: "disabled" }); };
    await page.goto(`${origin}/admin/operators`); let sheet = page.getByRole("dialog");
    const people = page.getByTestId("operator-workspace"), invite = () => page.getByRole("button", { name: "Invite", exact: true }).click(), back = () => page.getByRole("button", { name: "Back", exact: true }).click(); await people.getByText("Live Kitchen").waitFor(); await look("1-start");
    // Nothing can go out before the agreement is signed.
    await invite(); await sheet.getByText("Sign the operator agreement first").waitFor(); assert.ok(await sheet.getByRole("button", { name: "Send invitation" }).isDisabled()); await sheet.getByRole("button", { name: "Read and sign" }).click();
    await sheet.getByRole("heading", { name: "Food court operator agreement" }).waitFor(); await look("2-agreement");
    // Go to a part, change it in place, and add and remove one. The numbers stay in order.
    await sheet.getByLabel("Go to a part").selectOption({ label: "Promotional Offers and Milestone Rewards" }); await sheet.getByText("11 of 25").waitFor(); await sheet.getByText("The Operator bears no part of the cost of any promotion run by Bro & Bro and has no role in its management.").waitFor(); await look("2-offers");
    await sheet.getByLabel("Go to a part").selectOption({ label: "Approved Payout" }); await look("2-pay");
    await sheet.getByRole("button", { name: "Edit Payout Schedule and Terms" }).click(); await sheet.getByLabel("Name of this part").fill("Payout Schedule and Terms."); assert.ok(await sheet.getByRole("button", { name: /^Next/ }).isDisabled(), "A part being changed isn't lost"); await sheet.getByRole("button", { name: "Done" }).click(); await sheet.getByText("Leave out the full stop").waitFor(); await sheet.getByLabel("Name of this part").fill("Your payments"); await look("2-edit"); await sheet.getByRole("button", { name: "Done" }).click(); await sheet.getByRole("heading", { name: "Your payments" }).waitFor();
    await sheet.getByRole("button", { name: "Add a part" }).click(); await sheet.getByLabel("Name of this part").fill("Sundays"); await sheet.getByLabel("What it says").fill("The food court is closed."); await sheet.getByRole("button", { name: "Done" }).click(); await sheet.getByRole("button", { name: "Edit Intellectual Property and Confidentiality" }).click(); await sheet.getByRole("button", { name: "Remove" }).click(); await sheet.getByRole("button", { name: "Remove" }).click();
    await sheet.getByRole("button", { name: "Edit as text" }).click(); const words = await sheet.getByLabel("Terms and conditions").inputValue(); assert.match(words, /\n\n13\. Your payments\n[\s\S]*\n\n25\. Sundays\nThe food court is closed\.$/);
    for (const need of ["making cost Rs 6, expected profit 50%. The Operator's profit is Rs 3. The final amount credited to the Operator is Rs 9", "The figures below are examples only", "Menu prices at the Food Court must remain reasonable for customers", "Bro & Bro holds the final authority to approve", "Selling prices are determined and revised solely by Bro & Bro", "An item shall be listed for sale only after Bro & Bro has approved it", "No further deduction shall be made from it", "decided, managed and funded in full by Bro & Bro", "The Operator's Menu takes the highest priority", "The Operator has the right to flag any Exclusive Product", "necessary organisational support", "They are not held for a weekly or monthly cycle", "Timely payout is the responsibility of Bro & Bro", "shall be strictly followed at all times"]) assert.ok(words.includes(need), need);
    assert.doesNotMatch(words, /₹|[‘’“”–—]/, "The PDF can only print plain letters"); await look("2-text");
    await sheet.getByRole("button", { name: /^Next/ }).click(); await sheet.getByRole("checkbox").check(); await look("3-sign"); await sheet.getByRole("button", { name: "Save and sign" }).click();
    await sheet.waitFor({ state: "detached" }); assert.equal(sent.at(-1)[1].useCompanySignature, true);
    await page.getByRole("button", { name: "Agreement and charges" }).click(); await sheet.getByText("Signed. Read, edit or sign again").waitFor(); await page.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" }); await look("4-list");
    for (const label of ["Invited", "Opened", "To check", "Correcting", "Approved", "Live"]) await people.locator(".fco-pill", { hasText: label }).first().waitFor();
    assert.equal(await people.getByText("Food Business 9").count(), 0); await page.getByRole("button", { name: /^Removed/ }).click(); await people.getByText("Food Business 9").waitFor(); await people.locator(".fco-pill", { hasText: "Cancelled" }).waitFor(); await page.getByRole("button", { name: /^All/ }).click();
    if (width !== 320) await page.screenshot({ path: `${out}/admin-${width}-4-all.png`, fullPage: true, animations: "disabled" });
    { // Signed with the earlier wording: the new one is offered, ready to sign.
      const current = agreement; agreement = { ...agreement, body: "1. Menu\nBro & Bro decides the menu." }; await page.reload(); await page.getByRole("button", { name: /New agreement wording is ready/ }).click(); await sheet.getByText("This is the new wording.").waitFor(); await look("4-new-wording"); await page.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" });
      agreement = current; await page.reload(); await people.getByText("Live Kitchen").waitFor(); assert.equal(await page.getByText("New agreement wording is ready").count(), 0);
    }
    // A new invitation. Only a food court nobody runs can be chosen.
    await invite(); assert.equal(await sheet.getByRole("radio", { name: /Sample Towers 7/ }).count(), 0); assert.ok(await sheet.getByRole("button", { name: "Send invitation" }).isDisabled());
    await sheet.getByRole("radio", { name: /Sample Towers 1/ }).click(); await sheet.getByLabel("Business name").fill("Sample Food Services"); await sheet.getByLabel("Contact person").fill("Ravi Sample"); await sheet.getByLabel("WhatsApp number").fill("98765 43210"); await sheet.getByLabel("Email address").fill("ravi@example"); await sheet.getByRole("button", { name: "Send invitation" }).click(); await sheet.getByRole("alert").waitFor(); await sheet.getByLabel("Email address").fill("ravi@example.invalid"); await look("5-invite");
    await sheet.getByRole("button", { name: "Send invitation" }).click(); await page.getByText("Invitation sent to ravi@example.invalid").first().waitFor();
    assert.deepEqual(drawn, [["1", 3, true]], "Their three animations are drawn with their name before the email goes");
    const [made, mail] = sent.slice(-2); assert.deepEqual([made[0], made[1].locationId, made[1].settlementCycle, "platformCommission" in made[1], "spaceCommission" in made[1], made[1].cc, mail], ["operator-onboarding", 1, "DAILY", false, false, ["accounts@example.invalid"], ["operator-onboarding/1/email", { token }]]);
    await page.mouse.move(1, 1); await page.getByText("Invitation sent to ravi@example.invalid").first().waitFor({ state: "detached" });
    // An email that fails still leaves a link to share.
    await people.locator("button.fco-row", { hasText: "Food Business 8" }).click(); await page.getByRole("button", { name: "Send link again" }).click(); await page.getByText("The email didn't go out. Copy the link").waitFor(); assert.equal(sent.at(-2)[0], "operator-onboarding/8/reissue"); assert.deepEqual(sent.at(-2)[1].cc, ["accounts@example.invalid"]);
    assert.match(decodeURIComponent(await page.getByRole("link", { name: "WhatsApp" }).getAttribute("href")), new RegExp(token)); await look("5-failed");
    await page.getByRole("button", { name: "Correct their email or number" }).click(); assert.equal(await sheet.getByLabel("Business name").inputValue(), "Food Business 8"); await page.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" }); await back();
    // Reply to what they suggested.
    await people.locator("button.fco-row", { hasText: "Food Business 10" }).click(); assert.equal(await page.getByRole("button", { name: "Send link again" }).count(), 0, "Nothing goes out before the reply"); await look("s1-asked"); await page.getByRole("button", { name: "Reply to suggestions" }).click(); await sheet.getByText("2 suggestions, 2 to answer").waitFor(); await look("s2-reply");
    const before = sent.length; await sheet.getByRole("button", { name: "Send reply" }).click(); assert.equal(await sheet.getByText("Choose Agree or Keep ours.").count(), 2); await sheet.getByRole("button", { name: "Agree", exact: true }).first().click(); await sheet.getByText("Change the wording to match what you agreed.").waitFor(); await sheet.getByLabel("Change the wording here").fill("Sample wording stands here for 45 days.\n- First sample point");
    await sheet.getByRole("button", { name: "Keep ours", exact: true }).nth(1).click(); await sheet.getByLabel("Tell Ravi why").fill("It is open on Sundays."); await sheet.getByRole("button", { name: "Sign and send reply" }).click(); await sheet.getByText("Tick the box to sign the new wording.").waitFor(); assert.equal(sent.length, before); await sheet.getByRole("checkbox").click(); await look("s3-answered"); await sheet.getByRole("button", { name: "Sign and send reply" }).click(); await sheet.waitFor({ state: "detached" });
    assert.deepEqual(sent.slice(-2), [["operator-onboarding/10/suggestions", { signed: true, answers: [{ id: 1, agree: true, heading: null, text: "Sample wording stands here for 45 days.\n- First sample point" }, { id: 2, agree: false, reply: "It is open on Sundays." }] }], ["operator-onboarding/10/email", { token, reply: true }]]);
    await people.locator(".fco-pill", { hasText: "Replied" }).waitFor(); await page.getByRole("button", { name: /Suggestions and replies/ }).click(); await sheet.getByText("You replied: It is open on Sundays.").waitFor(); await look("s4-record"); await page.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" }); await back();
    // Check and approve.
    await people.locator("button.fco-row", { hasText: "Sample Towers 4" }).click(); await page.getByRole("button", { name: "Check and approve" }).click(); await sheet.getByText("Sample Food Services LLP").first().waitFor(); await look("6-check"); assert.ok(await sheet.getByRole("button", { name: "Approve", exact: true }).isDisabled());
    await sheet.getByRole("checkbox", { name: "The bank account is theirs" }).click(); await sheet.getByRole("checkbox", { name: /I checked the papers/ }).click(); await look("7-approve"); await sheet.getByRole("button", { name: "Approve", exact: true }).click();
    await sheet.waitFor({ state: "detached" }); assert.deepEqual(sent.slice(-3).map(item => item[0]), ["operator-onboarding/4/bank/verify", "operator-onboarding/4/approve", "operator-onboarding/4/email"]); assert.deepEqual(sent.at(-2)[1], { verified: true });
    await context.close();
  }
  console.log("Operator onboarding passed");
} finally { await browser.close(); }
