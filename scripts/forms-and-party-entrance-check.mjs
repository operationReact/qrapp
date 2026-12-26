// Forms on a phone: the page must not move by itself while typing, and errors must be clear. Then the comic way into the party page.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", active: true, selectedByUser: true };
const company = { id: 1, name: "Sample", active: true };
const person = { id: 9, name: "Sample", role: "CUSTOMER", phone: "+910000000000", customerCompany: company, defaultLocation: location, locations: [location] };
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const browser = await chromium.launch({ headless: true });

async function open(width, height, { signedIn = false, calm = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: width < 700, reducedMotion: calm ? "reduce" : "no-preference", locale: "en-IN", serviceWorkers: "block" });
  await context.addInitScript(({ location, person, signedIn }) => {
    if (signedIn) { localStorage.setItem("active-location", JSON.stringify(location)); localStorage.setItem("user", JSON.stringify({ ...person, token: "fixture-not-a-real-token", info: person })); }
    // A stand-in for the iPhone's visible area, which the test shrinks and scrolls as the keyboard would.
    const view = new EventTarget(); Object.assign(view, { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
    // Read live, and too small until the page has loaded, as on a slow start.
    window.keyboard = 0; Object.defineProperties(view, { height: { get: () => document.readyState === "complete" ? innerHeight - window.keyboard : 200 }, width: { get: () => innerWidth } });
    Object.defineProperty(window, "visualViewport", { value: view, configurable: true });
    window.reveals = 0; const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args) { window.reveals += 1; return real.apply(this, args); };
  }, { location, person, signedIn });
  await context.route("https://api.broandbro.in/**", (route) => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/auth/login") return route.fulfill({ status: 401, json: { code: "invalid_credentials" }, headers });
    if (path.startsWith("/auth/me") && method === "DELETE") return route.fulfill({ status: 400, json: { error: "invalid_password" }, headers });
    const data = path === "/auth/me" ? person : path === "/api/locations/public" ? [location] : path.endsWith("/customer-companies") ? [company] : path === "/wallet/balance" ? { balance: 0 } : path === "/api/hall-of-happiness" ? { content: [] } : path === "/api/hall-of-happiness/config" ? { enabled: true } : [];
    return route.fulfill({ json: data, headers });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
  return { context, page };
}
const fits = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= screen.width), `${what}: sideways scrolling`);
const above = async (page, what, button) => { const a = await page.getByTestId("form-notice").boundingBox(), b = await button.boundingBox(); assert.ok(a.y + a.height <= b.y, `${what}: the message belongs above the button`); };

/** Opens the keyboard on a field, then pans the visible area up and down as an iPhone does while someone types. */
async function steady(page, selector, what) {
  await page.locator(selector).focus();
  await page.evaluate(() => { window.keyboard = 330; visualViewport.dispatchEvent(new Event("resize")); });
  await page.waitForTimeout(900);
  const before = await page.evaluate(() => ({ reveals: window.reveals, y: scrollY }));
  const state = await page.evaluate(() => [document.activeElement?.id || document.activeElement?.tagName, innerWidth, innerHeight, visualViewport.height, scrollY, document.documentElement.className].join(" "));
const moved = await page.evaluate(async () => {
    const seen = new Set();
    for (let i = 0; i < 40; i++) { visualViewport.offsetTop = 40 + i % 9 * 12; visualViewport.dispatchEvent(new Event("scroll")); await new Promise((r) => setTimeout(r, 30)); seen.add(scrollY); seen.add(document.documentElement.classList.contains("mobile-keyboard-open") ? "open" : "shut"); }
    await new Promise((r) => setTimeout(r, 700)); return { reveals: window.reveals, places: [...seen], y: scrollY };
  });
  assert.equal(moved.reveals, before.reveals, `${what}: the page scrolled by itself`);
  assert.deepEqual(moved.places, [before.y, "open"], `${what}: the page moved while typing (${state})`);
  await page.evaluate(() => { window.keyboard = 0; visualViewport.offsetTop = 0; document.activeElement.blur(); visualViewport.dispatchEvent(new Event("resize")); });
}

try {
  for (const [width, height] of [[320, 568], [390, 844], [412, 915], [1280, 800]]) {
    let { context, page } = await open(width, height);
    await page.goto(origin + "/login");
    const signIn = page.locator('.auth-login-form button[type="submit"]');
    await page.getByText("Customer Login", { exact: true }).first().click();
    if (!await page.locator("#password").waitFor({ timeout: 4000 }).then(() => true, () => false)) { await page.screenshot({ path: `${out}/sign-in-start.png` }); throw new Error("Sign-in form did not open"); }
    // The app focuses the heading for screen readers. On an iPhone that must not draw a box around it.
    await page.keyboard.press("Tab"); // after a key press the browser marks focus the way an iPhone does here
    const box = await page.evaluate(() => { document.documentElement.classList.add("capacitor-ios"); const title = document.querySelector(".auth-login-form h1, h1[tabindex]"); title.focus({ focusVisible: true }); const seen = [title.matches(":focus-visible"), getComputedStyle(title).outlineStyle]; const button = document.querySelector('.auth-login-form button[type="submit"]'); button.focus({ focusVisible: true }); seen.push(getComputedStyle(button).outlineStyle !== "none"); button.blur(); document.documentElement.classList.remove("capacitor-ios"); return seen; });
    assert.deepEqual(box, [true, "none", true], "No box around the heading, but one around a focused button");
    if (width < 700) await steady(page, "#identifier", "sign in");
    await signIn.click();
    await page.locator("#identifier-error").waitFor();
    await page.locator("#identifier").fill("9000000000");
    await signIn.click();
    assert.match(await page.locator("#password-error").innerText(), /Enter your password/);
    await page.locator("#password").fill("not-a-real-one");
    await signIn.click();
    await page.getByTestId("form-notice").getByText("That didn’t match").waitFor();
    await above(page, "sign in", signIn); await fits(page, "sign in");
    await page.screenshot({ path: `${out}/sign-in-${width}.png`, fullPage: true });

    // A fresh page: older Chromium forgets it is a touch screen after a full-page screenshot.
    await context.close(); ({ context, page } = await open(width, height));
    await page.goto(origin + "/register");
    await page.locator('input[name="registration-location"]').first().check();
    await page.locator('input[name="registration-company"]').first().check();
    await page.getByRole("button", { name: "Continue" }).click();
    // The step puts the reader on its heading first; only then does anyone tap a field.
    await page.waitForFunction(() => document.activeElement?.tagName === "H1");
    if (width < 700) await steady(page, "#registration-password", "create account");
    const create = page.locator('.auth-register-form button[type="submit"]');
    await create.click();
    await page.locator("#registration-name-error").waitFor();
    await page.locator("#registration-name").fill("Sample");
    await page.locator("#registration-mobile").fill("90000");
    await create.click();
    await page.locator("#registration-mobile-error").waitFor(); await fits(page, "create account");
    assert.equal(await page.locator("#registration-name-error").count(), 0);
    await page.screenshot({ path: `${out}/create-account-${width}.png`, fullPage: true });
    await page.locator("#registration-mobile").fill("9000000000"); await page.locator("#registration-password").fill("not-a-real-one"); await create.click();
    await page.locator("#registration-terms-error").waitFor();
    await context.close();

    const account = await open(width, height, { signedIn: true });
    await account.page.goto(origin + "/profile?view=security");
    await account.page.getByRole("button", { name: "Delete my account" }).click();
    const field = account.page.locator("#delete-account-password");
    await field.fill("not-a-real-one");
    const look = await field.evaluate((input) => { const box = input.closest("[data-slot=input-group]"), label = document.querySelector('label[for="delete-account-password"]').getBoundingClientRect(); return { outline: getComputedStyle(input).outlineStyle, shadow: getComputedStyle(input).boxShadow, ring: getComputedStyle(box).boxShadow, gap: box.getBoundingClientRect().top - label.bottom }; });
    assert.equal(look.outline, "none"); assert.equal(look.shadow, "none"); assert.notEqual(look.ring, "none");
    assert.ok(look.gap >= 6, "the highlight must not touch the label");
    await account.page.screenshot({ path: `${out}/delete-focus-${width}.png` });
    await account.page.locator(".bb-account-delete-form input[type=checkbox]").check();
    await account.page.getByRole("button", { name: "Permanently delete account" }).click();
    await account.page.locator("#delete-account-error").waitFor(); await fits(account.page, "delete account");
    await account.page.locator(".bb-account-danger").screenshot({ path: `${out}/delete-error-${width}.png` });
    await account.context.close();
  }

  // The comic opening: plays after a tap, goes away by itself, and stays out of the way otherwise.
  const { context, page } = await open(390, 844, { signedIn: true, calm: false });
  const cover = page.getByTestId("party-entrance"), planner = page.getByTestId("party-planner");
  await page.goto(origin + "/new-party-order"); await planner.waitFor();
  assert.equal(await cover.count(), 0, "a reload must open the page plainly");
  await page.goto(origin + "/party-orders");
  const start = page.locator('a[href="/new-party-order"]').first(); await start.click();
  await cover.waitFor({ state: "attached" }); await planner.waitFor(); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/party-entrance.png` });
  await cover.waitFor({ state: "detached", timeout: 6000 });
  await page.getByRole("button", { name: "Start planning" }).click(); await page.waitForURL(/step=2/);
  assert.equal(await cover.count(), 0, "a step inside the page must not play it");
  await page.goto(origin + "/party-orders"); await start.click(); await cover.waitFor({ state: "attached" }); await planner.waitFor(); await page.waitForTimeout(150);
  const from = Date.now(); await cover.click({ force: true, position: { x: 20, y: 20 } }); await cover.waitFor({ state: "detached" });
  assert.ok(Date.now() - from < 1600, "a tap must skip it");
  await context.close();
  const calm = await open(390, 844, { signedIn: true });
  await calm.page.goto(origin + "/party-orders"); await calm.page.locator('a[href="/new-party-order"]').first().click(); await calm.page.getByTestId("party-planner").waitFor();
  assert.equal(await calm.page.getByTestId("party-entrance").count(), 0, "reduced motion opens the page plainly");
  await calm.context.close();
  console.log("forms and party entrance: ok");
} finally { await browser.close(); }
