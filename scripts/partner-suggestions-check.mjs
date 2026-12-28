import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// A partner asks for changes before signing, and the super admin answers. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true }), token = "a".repeat(43), hash = "f".repeat(64);
const { PARTNER_TERMS_DRAFT: terms } = await import(process.env.TERMS_FILE || "../frontend/src/content/partnerTermsDraft.js");
const blocks = terms.split(/\n{2,}/), at = blocks.findIndex(block => /ending/i.test(block.split("\n")[0])), [heading, ...lines] = blocks[at].split("\n"), oldText = lines.join("\n"), newText = oldText.replace(/\d+ days/, "90 days");
assert.ok(at > 0 && oldText !== newText);
const signature = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='90'%3E%3Cpath d='M10 60q40-70 70 0t90-20 90 10' fill='none' stroke='%23222' stroke-width='4'/%3E%3C/svg%3E";
const offer = { completed: false, partnerName: "Lakeview Tech Park", phone: "9000000012", contactName: "Kavya Rao", approved: false, ratePercent: 3, basis: "NET_SALES", logoUrl: null, email: "kavya@lakeview.example", locations: ["Lakeview Block B"], terms, offerHash: hash, waiting: false, suggestions: [], companySigner: { name: "Arun Kumar", title: "Partner", signature, signedAt: "2026-12-20T05:00:00Z" }, bankRequired: true, bankKnown: false, details: { legalName: "Lakeview Tech Park LLP", businessType: null, address: null } };
const asked = [{ id: 1, part: at, heading, oldText, want: "Make the notice 90 days.", why: "Our tenants need time to plan lunch.", status: "SENT", newText: null, reply: null }, { id: 2, part: null, heading: null, oldText: null, want: "Keep one counter open on Saturdays.", why: null, status: "SENT", newText: null, reply: null }];
const answered = [{ ...asked[0], status: "AGREED", newText }, { ...asked[1], status: "KEPT", reply: "Too few people come on Saturdays. We can look again after three months." }];
let sent = [], opened = offer, left = null, afterAnswer = null;
const place = { id: 1, name: "Lakeview Block B", active: true };
const partner = { id: 5, displayName: "Lakeview", legalName: "Lakeview Tech Park LLP", status: "ACTIVE", locationCount: 1, primaryContactName: "Kavya Rao", primaryContactEmail: "kavya@lakeview.example", primaryContactPhone: "+919000000012" };
const invitation = { id: 8, status: "OPENED", contactName: "Kavya Rao", email: "kavya@lakeview.example", termsVersion: 1, emailState: "SENT", sentAt: "2026-12-26T05:00:00Z", expiresAt: "2099-01-01T00:00:00Z", expired: false, openedAt: "2026-12-26T06:00:00Z", cc: [], checks: [], needed: [], remindersSent: 0, ratePercent: 3, basis: "NET_SALES", suggestionsAt: "2026-12-27T06:00:00Z", answeredAt: null, tailored: false };
const status = suggestions => ({ invitation, suggestions: suggestions.map(item => ({ ...item, round: 1 })), signedBefore: false, defaultCc: [], commission: null, art: null });
async function open(width, path, admin) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: 1, name: "Boss", role: "SUPER_ADMIN", isAdmin: false, isSuperUser: true, locations: [place], defaultLocation: place, phone: "+910000004670" };
  if (admin) await context.addInitScript(({ profile, place }) => { localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify({ ...place, selectedByUser: true })); }, { profile, place });
  if (process.env.FONT) { await context.route("https://fonts.googleapis.com/**", r => r.fulfill({ contentType: "text/css", headers: { "access-control-allow-origin": "*" }, body: "@font-face{font-family:'Instrument Sans';font-weight:400 700;src:url(https://fonts.gstatic.com/i.woff2)}" })); await context.route("https://fonts.gstatic.com/**", r => r.fulfill({ path: process.env.FONT, contentType: "font/woff2", headers: { "access-control-allow-origin": "*" } })); }
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), p = new URL(request.url()).pathname, headers = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "*, authorization, content-type", "access-control-allow-methods": "*" }, json = body => route.fulfill({ json: body, headers });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.method() !== "GET") {
      const body = JSON.parse(request.postData() || "null");
      if (p.endsWith("/open")) return json(opened);
      sent.push([p, body]);
      if (left) { const message = left; left = null; return route.fulfill({ status: 409, json: { message }, headers }); }
      if (p.endsWith("/suggest")) return json({ ...offer, waiting: true, suggestions: asked });
      if (p.endsWith("/withdraw")) return json(offer);
      if (p.endsWith("/onboarding/suggestions")) return json(afterAnswer);
      return json({ id: 1 });
    }
    if (p === "/auth/me") return json(profile);
    if (p === "/api/v1/partners") return json([partner]);
    if (p === "/api/v1/partners/5") return json(partner);
    if (p === "/api/v1/partners/5/onboarding") return json(afterAnswer && sent.length ? afterAnswer : status(asked));
    if (p === "/api/v1/partners/5/locations") return json([{ id: 1, locationId: 1, locationName: place.name, status: "ACTIVE" }]);
    if (p === "/api/admin/partner-onboarding") return json([{ partnerId: 5, status: "OPENED", expired: false, openedAt: invitation.openedAt, expiresAt: invitation.expiresAt, suggestionsAt: invitation.suggestionsAt, needed: [], checks: [] }]);
    return json(p.startsWith("/api/locations") ? [place] : []);
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message)); await page.goto(origin + path);
  return { page, context, problems };
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${out}/${name}.png`, fullPage, animations: "disabled" });
const fits = async (page, name) => { const wide = await page.evaluate(() => { const limit = innerWidth + 1, box = document.querySelector("dialog[open]") || document.querySelector("main"); return [document.documentElement.scrollWidth > limit && "page", ...[...box.querySelectorAll("button, input, textarea, p, b, h3, li")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > limit || r.left < -1); }).map(e => e.outerHTML.slice(0, 90))].filter(Boolean); }); assert.deepEqual(wide, [], `${name} runs off the screen`); };

try {
  for (const width of [320, 390, 1280]) {
    sent = []; opened = offer; afterAnswer = null;
    let { page, context, problems } = await open(width, `/partner-onboarding#token=${token}`);
    const press = name => page.getByRole("button", { name, exact: true }).click(), box = page.getByRole("dialog");
    await press("Let's begin"); await page.getByText("Want something different?").waitFor(); assert.equal(await page.getByRole("button", { name: /^Suggest a change to/ }).count(), blocks.length); await fits(page, "agreement");
    await press("Next: company"); await page.getByLabel("City").waitFor(); await press("Back"); // Nothing changes for someone with no suggestions.
    await press(`Suggest a change to ${heading}`); await box.getByText("What it says now").first().waitFor(); assert.ok(await box.getByRole("button", { name: "Add suggestion" }).isDisabled());
    await box.getByLabel("What would you like instead?").fill(asked[0].want); await box.getByLabel("Why? (optional)").fill(asked[0].why); await fits(page, "dialog"); await shot(page, `${width}-1-suggest`, false); await box.getByRole("button", { name: "Add suggestion" }).click();
    await page.getByRole("button", { name: "Check 1 suggestion" }).waitFor(); await press("Something missing? Suggest a new point"); await box.getByLabel("What should it say?").fill("Saturdays too"); await box.getByRole("button", { name: "Add suggestion" }).click();
    await page.getByText("Saturdays too").waitFor(); await fits(page, "marked agreement"); await page.getByText("Your suggestion", { exact: true }).scrollIntoViewIfNeeded(); await shot(page, `${width}-2-agreement`, width < 800);
    // Left and came back: nothing typed is lost.
    await page.evaluate(t => { location.hash = `token=${t}`; }, token); await page.reload(); await press("Let's begin"); await press("Check 2 suggestions"); await page.getByText("We'll email our reply to you").waitFor();
    await page.getByRole("button", { name: "Edit", exact: true }).nth(1).click(); await box.getByLabel("What should it say?").fill(asked[1].want); await box.getByRole("button", { name: "Save", exact: true }).click(); await fits(page, "review"); await shot(page, `${width}-3-review`);
    left = "too_many_suggestions"; await press("Send 2 suggestions"); await page.getByRole("alert").getByText("You've sent several in the last hour.").waitFor(); sent = [];
    await press("Send 2 suggestions"); await page.getByRole("heading", { name: "We’ve got your suggestions" }).waitFor();
    assert.deepEqual(sent, [["/api/public/partner-onboarding/suggest", { token, offerHash: hash, items: [{ part: at, want: asked[0].want, why: asked[0].why }, { part: null, want: asked[1].want, why: null }] }]]);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("partner-suggestions")).length), 0); await fits(page, "waiting"); await shot(page, `${width}-4-waiting`);
    await press("Sign it as it is instead"); await page.getByText("Want something different?").waitFor(); assert.equal(sent.at(-1)[0], "/api/public/partner-onboarding/withdraw"); assert.deepEqual(problems, []); await context.close();
    // Our reply.
    opened = { ...offer, terms: blocks.with(at, `${heading}\n${newText}`).join("\n\n"), offerHash: "e".repeat(64), suggestions: answered };
    ({ page, context, problems } = await open(width, `/partner-onboarding#token=${token}`));
    await page.getByText("We've replied to your 2 suggestions").waitFor(); await page.locator(".po-change ins", { hasText: "90" }).waitFor(); await page.getByText("Too few people come on Saturdays.").waitFor(); assert.equal(await page.getByText("Updated", { exact: true }).count(), 1);
    await fits(page, "reply"); await shot(page, `${width}-5-reply`, false); await page.getByRole("button", { name: "Next: company", exact: true }).click(); await page.getByLabel("City").waitFor(); assert.deepEqual(problems, []); await context.close();
    // The super admin's answer.
    sent = []; ({ page, context, problems } = await open(width, "/admin/partners", true));
    await page.getByText("Reply to their suggestions").first().waitFor(); await page.getByRole("button", { name: /Lakeview/ }).first().click(); await page.getByRole("heading", { name: "Kavya suggested changes" }).waitFor(); await page.getByText("2 to answer").waitFor(); assert.equal(await page.getByRole("button", { name: "Send again" }).count(), 0);
    await fits(page, "admin"); await page.locator(".pa-asks").screenshot({ path: `${out}/${width}-6-admin.png` });
    await page.getByRole("button", { name: "Send reply", exact: true }).click(); assert.equal(await page.getByText("Choose Agree or Keep ours.").count(), 2); assert.equal(sent.length, 0);
    await page.getByRole("button", { name: "Agree", exact: true }).first().click(); const words = page.getByLabel("Change the wording here"); assert.equal(await words.inputValue(), oldText); await page.getByText("Change the wording to match what you agreed.").waitFor(); await words.fill(newText);
    await page.getByRole("button", { name: "Keep ours", exact: true }).nth(1).click(); await page.getByLabel("Tell Kavya why").fill(answered[1].reply); await page.getByText("All answered").waitFor();
    await page.getByRole("button", { name: "Sign and send reply" }).click(); await page.getByText("Tick the box to sign the new wording.").waitFor(); assert.equal(sent.length, 0); await page.getByLabel(/sign it for Bro & Bro/).check(); await fits(page, "admin answers"); await page.locator(".pa-asks").screenshot({ path: `${out}/${width}-7-admin.png` });
    afterAnswer = { ...status(answered), invitation: { ...invitation, suggestionsAt: null, answeredAt: "2026-12-28T06:00:00Z", tailored: true, emailState: "UNKNOWN" }, link: "https://broandbro.in/partner-onboarding#token=x" };
    await page.getByRole("button", { name: "Sign and send reply" }).click(); await page.getByText("2 suggestions answered, 1 agreed").click(); await page.getByRole("button", { name: "Copy link" }).waitFor();
    assert.deepEqual(sent, [["/api/v1/partners/5/onboarding/suggestions", { signed: true, answers: [{ id: 1, agree: true, heading: null, text: newText.trim() }, { id: 2, agree: false, reply: answered[1].reply }] }]]);
    await fits(page, "admin after"); await shot(page, `${width}-8-admin`, width < 800); assert.deepEqual(problems, []); await context.close(); console.log(width, "ok");
  }
} finally { await browser.close(); }
