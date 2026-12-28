// A partner's way in, from the invitation link to signed, on phones and laptops, and the admin side that sends, checks and approves.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const token = "A".repeat(43), headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const terms = Array.from({ length: 14 }, (_, n) => `${n + 1}. Sample clause\nThis is sample wording that stands in for the real agreement. It runs for a few lines so that the page has a realistic length to scroll through.`).join("\n\n");
const inked = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#fff"/><path d="M20 130C90 20 130 20 120 110S190 60 220 110s60-50 90 0 80-60 260-30" fill="none" stroke="#1b2f8f" stroke-width="7"/></svg>`)}`;
const invitation = (more) => ({ completed: false, approved: false, partnerName: "Sample Business Park", contactName: "Kavya Sample", phone: "+910000000021", email: "kavya@example.invalid", locations: ["Tower A", "Tower B"], logoUrl: `data:image/svg+xml,${encodeURIComponent(logoSvg)}`, art: { ratio: 3.6, colours: ["#883125", "#b37c27", "#1a1a18", "#ffffff"] }, ratePercent: 5, basis: "NET_SALES", terms, offerHash: "h".repeat(64), companySigner: { name: "Sample Owner", title: "Designated Partner", signature: dot, signedAt: "2026-12-27T10:00:00Z" }, bankRequired: true, bankKnown: false, details: { legalName: "Sample Business Park LLP" }, ...more });
const browser = await chromium.launch({ headless: true });
const fits = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: sideways scrolling`);
const look = async (page, name) => { await fits(page, name); await page.screenshot({ path: `${out}/${name}.png`, animations: "disabled" }); };
const stage = (page) => page.locator(".ps").first().evaluate((svg) => ({ scene: svg.dataset.scene, sign: svg.querySelector('[data-part="sign"]').textContent, ribbon: Number(svg.querySelector('[data-part="ribbon-left"]').getAttribute("opacity")), people: svg.querySelector('[data-part="people"]').childElementCount > 0 }));
// A made-up company logo: a red-brown mark with some gold.
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="100"><path d="M10 90L50 10l40 80z" fill="#883125"/><path d="M30 90l20-40 20 40z" fill="#b37c27"/><path d="M110 30h240v40H110z" fill="#883125"/></svg>`;

async function partner(width, height, data) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, locale: "en-IN", serviceWorkers: "block" }), sent = [];
  await context.route("https://api.broandbro.in/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/open")) return route.fulfill({ json: data, headers });
    if (path.endsWith("/code") || path.endsWith("/accept")) {
      const body = route.request().postDataJSON(); sent.push([path.split("/").at(-1), body]);
      if (body.code === "111111") return route.fulfill({ status: 400, json: { message: "invalid_otp" }, headers });
      return route.fulfill({ json: { completed: true }, headers });
    }
    return route.fulfill({ json: [], headers });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
  await page.goto(`${origin}/partner-onboarding#token=${token}`);
  return { context, page, sent };
}

try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1180], [1024, 768], [1440, 900]]) {
    const { context, page, sent } = await partner(width, height, invitation()), name = (step) => `${width}-${step}`, main = page.locator(".po-foot .po-main");
    await page.getByRole("heading", { name: "Welcome, Sample Business Park. We’re so glad you’re here." }).waitFor();
    assert.ok(!page.url().includes(token), "The private link must leave the address bar");
    assert.equal((await stage(page)).scene, "invite"); await page.waitForTimeout(5800); assert.equal((await stage(page)).people, true, "The two companies shake hands");
    await look(page, name("1-welcome"));
    const wide = width >= 900, picture = await page.locator(".po-stage").boundingBox(), sheet = await page.locator(".po-sheet").boundingBox();
    if (wide) assert.ok(sheet.x >= picture.x + picture.width, "On a laptop the building stands beside the form"); else assert.ok(sheet.y >= picture.y + picture.height - 1, "On a phone the building stands above the form");
    const button = await main.boundingBox(); assert.ok(button.y + button.height <= height, "The button is in reach without scrolling");
    await main.click(); await page.getByRole("heading", { name: "The agreement" }).waitFor(); await page.getByText("5% of the amount paid").waitFor(); await page.waitForTimeout(800); await look(page, name("2-agreement"));
    await main.click(); await page.getByRole("heading", { name: "Your company" }).waitFor();
    await main.click(); await page.getByText("Enter your registered address.").waitFor();
    await page.getByLabel("Registered address").fill("14, Sample Road"); await page.getByLabel("City").fill("Hyderabad"); await page.getByLabel("PIN code").fill("500081"); await page.getByLabel("State").fill("Telangana");
    await main.click(); await page.getByText("Enter the PAN so we can pay you.").waitFor(); await page.locator("#po-pan").fill("aabcu9603r"); await look(page, name("3-company"));
    await main.click(); await page.getByRole("heading", { name: "Bank details" }).waitFor(); assert.equal(await page.getByRole("button", { name: "Skip for now" }).count(), 0);
    await page.getByLabel("Name on the account").fill("Sample Business Park LLP"); await page.getByLabel("Account number", { exact: true }).fill("000000123456"); await page.getByLabel("Account number again").fill("000000123456"); await page.getByLabel("Bank", { exact: true }).fill("Sample Bank"); await page.getByLabel("IFSC").fill("TEST0123456");
    await main.click(); await page.getByText("Add a photo of a cancelled cheque or passbook.").waitFor();
    await page.locator("#po-cheque").setInputFiles({ name: "cheque.png", mimeType: "image/png", buffer: Buffer.from(dot.split(",")[1], "base64") }); await page.getByText("Change photo").waitFor(); await look(page, name("4-bank"));
    await main.click(); await page.getByRole("heading", { name: "Sign the agreement" }).waitFor(); await page.waitForTimeout(1300); assert.equal((await stage(page)).ribbon, 1, "A ribbon is across the door before signing"); assert.equal(await page.locator("input[type=password]").count(), 0, "No password when signing");
    await page.getByLabel("Your role").fill("Director"); await page.getByRole("button", { name: "Use my typed name" }).click(); await page.locator("#po-accepted").check(); await look(page, name("5-sign"));
    assert.equal(sent.length, 0); await main.click();
    const box = page.getByRole("dialog"); await box.getByText(/number ending 21/).waitFor(); await look(page, name("6-code"));
    await box.getByLabel("6-digit code").fill("111111"); await box.getByRole("button", { name: "Confirm and sign" }).click(); await box.getByText(/That code isn't right/).waitFor();
    await box.getByLabel("6-digit code").fill("123456"); await box.getByRole("button", { name: "Confirm and sign" }).click();
    await page.getByRole("heading", { name: "We’re partners, Kavya." }).waitFor(); await page.getByText("Login details coming soon").waitFor(); await page.waitForTimeout(4600); { const now = await stage(page); assert.deepEqual([now.sign, now.ribbon, now.people], ["Opening soon", 0, true]); } await look(page, name("7-signed"));
    const [, body] = sent.at(-1); assert.deepEqual([sent.map(([path]) => path), body.pan, body.code, body.cheque.startsWith("data:image/jpeg"), body.accountNumber, "password" in body], [["code", "accept", "accept"], "AABCU9603R", "123456", true, "000000123456", false]);
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes("000000123456"), "Bank details are never kept on the phone");
    await context.close();
  }
  // No commission: no page, word or field about money.
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const { context, page, sent } = await partner(width, height, invitation({ ratePercent: null, basis: null, bankRequired: false })), main = page.locator(".po-foot .po-main");
    const silent = async () => assert.doesNotMatch(await page.locator("body").innerText(), /commission|statement|payout|bank/i); await page.getByText("What your people get").waitFor(); await silent(); await look(page, `${width}-free-1-welcome`); await main.click(); await page.getByRole("heading", { name: "The agreement" }).waitFor(); await silent(); await main.click(); await silent();
    for (const [label, text] of [["Registered address", "14, Sample Road"], ["City", "Hyderabad"], ["PIN code", "500081"], ["State", "Telangana"]]) await page.getByLabel(label).fill(text);
    await main.click(); await page.getByText("Step 3 of 3").waitFor(); assert.equal(await page.getByLabel("Account number", { exact: true }).count(), 0, "No bank page without a commission");
    await page.getByLabel("Your role").fill("Director"); await page.getByRole("button", { name: "Use my typed name" }).click(); await page.locator("#po-accepted").check(); await main.click();
    await page.getByLabel("6-digit code").fill("123456"); await page.getByRole("button", { name: "Confirm and sign" }).click(); await page.getByRole("heading", { name: /We’re partners/ }).waitFor();
    assert.equal(sent.at(-1)[1].accountNumber, ""); await context.close();
  }
  { const { context, page } = await partner(390, 844, { completed: true, approved: true, partnerName: "Sample Business Park", contactName: "Kavya Sample", phone: "+910000000021", ratePercent: null }); await page.getByRole("heading", { name: "Your food court is open." }).waitFor(); await page.getByRole("link", { name: "Sign in" }).waitFor(); await page.waitForTimeout(1500); await look(page, "390-approved"); await context.close(); }

  // Opening day: the first sign-in with the emailed password.
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", serviceWorkers: "block" }), user = { id: 50, name: "Kavya Sample", phone: "+910000000021", role: "PARTNER_ADMIN", mustChangePassword: true }, sent = [];
    await context.addInitScript((value) => { if (!localStorage.getItem("user")) localStorage.setItem("user", JSON.stringify({ ...value, token: "fixture-not-a-real-token" })); }, user);
    await context.route("https://api.broandbro.in/**", (route) => {
      const request = route.request(), path = new URL(request.url()).pathname, give = (json) => route.fulfill({ json, headers });
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (path === "/api/v1/partner-welcome") return give({ partnerName: "Sample Business Park", logoUrl: invitation().logoUrl, art: invitation().art });
      if (path === "/auth/me" && request.method() === "PUT") { sent.push(request.postDataJSON()); return give(user); }
      if (path === "/auth/login") return give({ token: "another-fixture", user: { ...user, mustChangePassword: false } });
      if (path === "/auth/me") return give({ ...user, mustChangePassword: !sent.length });
      return give([]);
    });
    const page = await context.newPage(); await page.goto(`${origin}/partner`); await page.waitForURL("**/change-password");
    await page.getByRole("heading", { name: "Welcome in, Kavya." }).waitFor(); const save = page.getByRole("button", { name: "Save and open my account" });
    await page.locator("#po-password").fill("short"); await save.click(); await page.getByText("Use at least 10 characters.").waitFor();
    await page.locator("#po-password").fill("my own password"); await page.locator("#po-again").fill("another"); await save.click(); await page.getByText("The two passwords don't match.").waitFor(); await page.waitForTimeout(3300); await look(page, `${width}-first-password`);
    await page.locator("#po-again").fill("my own password"); await save.click(); await page.waitForURL("**/partner"); assert.deepEqual(sent, [{ newPassword: "my own password" }]);
    await context.close();
  }

  // The admin side.
  const person = { id: 1, name: "Sample Owner", role: "SUPER_ADMIN", phone: "+910000000001", isSuperUser: true };
  for (const [width, height] of [[320, 640], [390, 844], [1280, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, reducedMotion: "reduce", locale: "en-IN", serviceWorkers: "block" }), sent = [], drawn = [], art = {}, signed = [], agreement = {};
    await context.addInitScript((user) => { localStorage.setItem("user", JSON.stringify({ ...user, token: "fixture-not-a-real-token", info: user })); }, person);
    const one = (id, displayName, more) => ({ id, displayName, legalName: `${displayName} LLP`, partnerCode: `BB${id}`, status: "ACTIVE", locationCount: 1, primaryContactName: "Kavya Sample", primaryContactEmail: "kavya@example.invalid", primaryContactPhone: "+919876543210", registeredAddress: "14, Sample Road", city: "Hyderabad", pincode: "500081", pan: "AABCU9603R", bankName: "Sample Bank", maskedAccountNumber: "••••3456", accountHolderName: `${displayName} LLP`, ifsc: "TEST0123456", ...more });
    const partners = [one(7, "Sample Business Park"), one(8, "Lake Offices", { logoUrl: "https://media.example.invalid/locations/partner-logos/lake.png" }), one(9, "Orbit Towers"), one(10, "Metro One"), one(11, "Old Towers", { status: "INACTIVE" })];
    const row = (more) => ({ status: "INVITED", emailState: "SENT", email: "kavya@example.invalid", expiresAt: "2027-01-03T10:00:00Z", expired: false, needed: ["company", "signer", "pan", "bank"], checks: [], cc: [], ratePercent: 5, basis: "NET_SALES", ...more });
    const states = { 7: row({ id: 1, status: "COMPLETED", openedAt: "2026-12-26T10:00:00Z", acceptedAt: "2026-12-27T10:00:00Z", acceptedName: "Kavya Sample", contactName: "Kavya Sample", acceptedTitle: "Director", hasCheque: true, checks: ["company"] }), 9: row({ id: 2, openedAt: "2026-12-26T10:00:00Z" }), 10: row({ id: 3, status: "COMPLETED", acceptedAt: "2026-12-20T10:00:00Z", approvedAt: "2026-12-21T10:00:00Z", acceptedName: "Kavya Sample", contactName: "Kavya Sample" }) };
    await context.route("https://api.broandbro.in/**", (route) => {
      const request = route.request(), path = new URL(request.url()).pathname, give = (json) => route.fulfill({ json, headers });
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const [, id, rest = ""] = path.match(/\/api\/v1\/partners\/(\d+)\/?(.*)$/) || [], wrap = () => ({ invitation: states[id] || null, commission: null, signedBefore: states[id]?.status === "COMPLETED", defaultCc: ["accounts@example.invalid"], art: art[id] || null });
      if (request.method() === "POST" && rest === "onboarding/art") { drawn.push(request.postDataBuffer()); art[id] = { madeFrom: request.postDataBuffer().toString("latin1").match(/name="madeFrom"\r\n\r\n(.*)\r\n/)[1], pictures: "https://example.invalid/" }; return give(art[id]); }
      if (request.method() === "POST" && id) { const body = request.postDataJSON(); sent.push([rest, body]); if (rest.endsWith("checks")) states[id].checks = body.done; if (rest.endsWith("approve")) Object.assign(states[id], { approvedAt: "2026-12-27T12:00:00Z", loginSentAt: "2026-12-27T12:00:00Z", loginEmailState: "FAILED", loginWaiting: true }); if (rest.endsWith("login")) states[id].loginEmailState = "SENT"; if (rest.endsWith("invite")) return give({ link: "https://example.invalid/", emailState: "SENT" }); if (rest.endsWith("fix")) return give({ emailState: "SENT" }); return give(wrap()); }
      if (path === "/auth/me") return give(person);
      if (path === "/api/v1/partners") return give(partners);
      if (path === "/api/admin/partner-onboarding") return give(Object.entries(states).map(([partnerId, state]) => ({ ...state, partnerId: Number(partnerId) })));
      if (path === "/api/admin/partner-terms" && request.method() === "POST") { signed.push(request.postDataJSON()); Object.assign(agreement, { signerName: "VANGAPANDU PEDDIRAJU", signerTitle: "Director", signature: inked }); }
      if (path === "/api/admin/partner-terms") return give({ company: { name: "VANGAPANDU PEDDIRAJU", title: "Director", signature: inked }, version: 3, body: "1. About\nSample clause.\n\n2. Your commission\nPaid monthly.", plainBody: "1. About\nSample clause.", signerName: "Sample Owner", signerTitle: "Designated Partner", signature: dot, ...agreement });
      if (rest === "onboarding/logo") return id === "8" ? route.fulfill({ body: logoSvg, contentType: "image/svg+xml", headers }) : route.fulfill({ status: 404, json: { message: "logo_not_found" }, headers });
      if (rest === "onboarding/cheque") return route.fulfill({ body: Buffer.from(dot.split(",")[1], "base64"), contentType: "image/png", headers });
      if (rest === "onboarding") return give(wrap());
      if (rest === "locations") return give([{ id: 1, locationId: 3, locationName: "Tower A", status: "ACTIVE", relationshipType: "PRIMARY" }]);
      if (id && !rest) return give(partners.find((item) => item.id === Number(id)));
      return give([]);
    });
    const page = await context.newPage(); page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
    await page.goto(`${origin}/admin/partners`);
    await page.getByRole("button", { name: "Signed 1" }).waitFor(); { const sheet = await page.locator(".pa-body").boundingBox(); assert.ok(width < 700 ? sheet.x === 0 && sheet.width === width : sheet.x + sheet.width >= width - 20, "The sheet reaches the edge"); } await look(page, `${width}-admin-1-list`);
    await page.getByRole("button", { name: "Signed 1" }).click(); assert.equal(await page.locator(".pa-cards li").count(), 1); await page.getByRole("button", { name: "All 4" }).click();
    // Turned-off partners are hidden until asked for, and the choice is remembered.
    assert.equal(await page.getByText("Old Towers").count(), 0, "Turned-off partners are hidden"); await page.getByRole("button", { name: "Off 1" }).click(); await page.getByText("Old Towers").waitFor(); await page.getByRole("button", { name: "All 4" }).click();
    await page.getByRole("button", { name: "Show 1 turned off" }).scrollIntoViewIfNeeded(); await look(page, `${width}-admin-1-hidden`); await page.getByRole("button", { name: "Show 1 turned off" }).click(); assert.match(await page.locator(".pa-cards li").last().innerText(), /Old Towers/);
    await page.reload(); await page.getByRole("button", { name: "All 5" }).waitFor(); await page.getByRole("button", { name: "Hide turned off" }).scrollIntoViewIfNeeded(); await look(page, `${width}-admin-1-shown`); await page.getByRole("button", { name: "Hide turned off" }).click(); assert.equal(await page.locator(".pa-cards li").count(), 4); await page.evaluate(() => window.scrollTo(0, 0));
    // Invite one without a commission, with people copied.
    await page.getByRole("button", { name: /Lake Offices/ }).click(); await page.getByRole("button", { name: "Invite", exact: true }).click();
    const cc = page.getByLabel("Copy to, separated by commas"); await cc.fill("legal@example.invalid, wrong@"); await cc.press("Enter"); await page.getByText("Check the email in red.").waitFor();
    await page.getByRole("button", { name: "Send invitation" }).click(); await look(page, `${width}-admin-2-invite`); assert.equal(sent.length, 0);
    assert.equal(await page.getByRole("switch", { name: "Pay them a commission" }).isChecked(), false); { const row = await page.locator(".ptn-switch").boundingBox(), knob = await page.getByRole("switch").boundingBox(); assert.ok(knob.x + knob.width >= row.x + row.width - 2 && row.height < 60, "The switch sits at the end of its row"); } assert.equal(await page.getByText(/version/i).count(), 0);
    await page.getByRole("button", { name: "Read", exact: true }).click(); await page.getByRole("heading", { name: "What they sign" }).waitFor(); await page.getByText("Sample clause.").waitFor(); assert.equal(await page.getByText(/commission/i).count(), 0); await look(page, `${width}-admin-2-read`);
    await page.getByRole("button", { name: "Done" }).click();
    // The director's signature from the invoices replaces one drawn earlier.
    await page.getByRole("button", { name: /^Use VANGAPANDU PEDDIRAJU/ }).click(); await page.getByAltText("Signature of VANGAPANDU PEDDIRAJU").waitFor(); const agree = page.getByRole("checkbox", { name: /VANGAPANDU PEDDIRAJU agrees to sign it/ });
    { const box = await agree.boundingBox(), words = await page.locator(".pa-signing label.pa-check span").boundingBox(); assert.ok(words.x > box.x + box.width && Math.abs(words.y - box.y) < 12, "The tick box is beside its words"); }
    await page.waitForTimeout(250); await look(page, `${width}-admin-2-signature`); const foot = await page.locator(".pa-signing .iv-foot").boundingBox(), last = await page.locator(".pa-signing .pf-body > *").last().boundingBox(); assert.ok(foot.y - last.y - last.height < 60, "No empty space under the signature");
    await page.getByRole("button", { name: "Someone else signs" }).click(); assert.equal(await page.getByLabel("Your name").inputValue(), ""); await look(page, `${width}-admin-2-other`); await page.getByRole("button", { name: /^Use VANGAPANDU PEDDIRAJU/ }).click();
    assert.ok(await page.getByRole("button", { name: "Save and sign" }).isDisabled()); await agree.check(); await page.getByRole("button", { name: "Save and sign" }).click(); await page.getByText("Signed by VANGAPANDU PEDDIRAJU").waitFor(); assert.equal(signed.length, 1); assert.equal(signed[0].useCompanySignature, true); assert.equal(signed[0].signature, null); assert.equal(await page.getByRole("button", { name: /^Use VANGAPANDU/ }).count(), 0);
    await page.getByRole("button", { name: "Remove wrong@" }).click(); await page.getByLabel("Copy these people every time").check();
    await page.getByRole("button", { name: "See the email" }).click(); await page.getByText("We're excited to welcome Lake Offices as our partner.").waitFor(); await page.waitForTimeout(400); { const top = await page.locator(".pa-mail-top").boundingBox(), scene = await page.locator(".pa-mail-top .ps").boundingBox(); assert.ok(scene.height > 200 && scene.y + scene.height <= top.y + top.height + 1, "The email picture is shown whole"); assert.equal(await page.locator(".pa-mail-top image").count(), 2, "Both logos are on the buildings"); } await look(page, `${width}-admin-3-email`); await page.getByRole("button", { name: "Back to the invitation" }).click();
    await page.getByRole("button", { name: "Send invitation" }).click(); await page.getByText("Invitation emailed to").waitFor({ timeout: 120000 });
    assert.equal(drawn.length, 1); { const all = drawn[0], at = [...all.toString("latin1").matchAll(/GIF89a/g)].map((match) => match.index); assert.equal(at.length, 3, "Three animations"); assert.ok(all.length < 6e6, `The animations are ${all.length} bytes`); assert.match(all.toString("latin1"), /#883125,#b37c27/, "Drawn in the logo's colours");
      if (width === 390) for (const [n, name] of ["invite", "soon", "open"].entries()) await writeFile(`${out}/${name}.gif`, all.subarray(at[n], at[n + 1] ?? all.length)); }
    assert.deepEqual(sent[0], ["onboarding/invite", { ratePercent: 0, basis: "NET_SALES", cc: ["accounts@example.invalid", "legal@example.invalid"], rememberCc: true, renew: false }]);
    // Check and approve the one who signed.
    await page.getByRole("button", { name: "All partners" }).click(); await page.getByRole("button", { name: /Sample Business Park/ }).click();
    await page.getByRole("button", { name: "3 checks left" }).waitFor(); await look(page, `${width}-admin-4-check`);
    await page.getByRole("button", { name: "See cheque" }).click(); await page.getByRole("img", { name: /Cheque or passbook from/ }).waitFor(); await page.keyboard.press("Escape");
    for (const label of [/Who signed/, /^PAN/, /Bank account/]) { await page.getByRole("checkbox", { name: label }).click(); await page.waitForTimeout(250); }
    await page.getByText("Ready. Waiting to open").waitFor(); await look(page, `${width}-admin-5-ready`);
    await page.getByRole("button", { name: "Food court is open" }).click(); await page.getByText("This email has a password").waitFor(); await page.waitForTimeout(250); await look(page, `${width}-admin-5-send`);
    await page.getByRole("button", { name: "Send login" }).click(); await page.getByRole("heading", { name: "The food court is open" }).waitFor({ timeout: 120000 }); assert.equal(drawn.length, 2, "A partner without a logo gets a picture with their name");
    await page.getByRole("button", { name: "Send login again" }).click(); await page.getByText("Waiting for Kavya to choose a password").waitFor(); assert.equal(drawn.length, 2, "Drawn once, then reused"); await look(page, `${width}-admin-5-live`);
    await page.getByRole("button", { name: "Details" }).click(); await page.getByText("Partner ID").waitFor(); await look(page, `${width}-admin-6-details`);
    await page.getByRole("button", { name: "All partners" }).click(); await page.getByRole("button", { name: /Orbit Towers/ }).click(); await page.getByText("Opened, not signed yet").waitFor(); await page.getByRole("button", { name: "Assign another location" }).waitFor(); await page.getByRole("button", { name: "Cancel invitation" }).click(); await page.getByRole("button", { name: "Stop the link" }).waitFor(); await page.getByRole("button", { name: "Keep it" }).click(); await look(page, `${width}-admin-7-opened`); if (width < 700) { const box = await page.locator(".ptn-tabs").boundingBox(); assert.ok(box.x >= 10 && box.x + box.width <= width - 10, "Tabs stay inside the page"); }
    await context.close();
  }
  console.log("partner onboarding: ok");
} finally { await browser.close(); }
