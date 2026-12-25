import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
// Looks at the wall, books a party from a post, shares a party, and sets menus as the super admin. No real API is called.
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR;
await mkdir(out, { recursive: true });
const location = { id: 1, name: "Meenakshi Towers", active: true }, art = name => `${origin}/wall/${name}.svg`;
const photo = (id, name) => ({ id, imageUrl: art(name), thumbnailUrl: art(name), caption: "The live dosa counter stole the show. Nobody left hungry!" });
const posts = [
  { id: 10, title: "Rohan turns 30", eventType: "Birthday", caption: "The live dosa counter stole the show. Nobody left hungry!", place: "Meenakshi Towers", publishedAt: new Date(Date.now() - 2 * 86400000).toISOString(), sourceType: "CUSTOMER", likes: 128, liked: false, menu: ["Biryani", "Paneer Tikka", "Live Dosa Counter", "Cake"], guests: 40, perGuest: 249, photos: [photo(10, "birthday"), photo(11, "feast"), photo(12, "office")] },
  { id: 20, title: null, eventType: "Housewarming", caption: "New home, full plates", place: null, publishedAt: new Date(Date.now() - 9 * 86400000).toISOString(), sourceType: "ADMIN_CURATED", likes: 0, liked: false, menu: [], guests: null, perGuest: null, photos: [photo(20, "feast")] },
];
const menus = [["MENU", "Snack box", "Samosa, Sandwich, Cold drink", 129], ["MENU", "Party meal", "Biryani, Starter, Sweet", 249], ["MENU", "Grand feast", "Two biryanis, Three starters, Two sweets", 399], ["EXTRA", "Birthday cake", "", 1200], ["EXTRA", "Live dosa counter", "", 3500], ["EXTRA", "Decoration", "", 4500]].map(([kind, name, dishes, price], i) => ({ id: i + 1, kind, name, dishes, price, active: true, sortOrder: i }));
const results = { saw: 214, tapped: 31, asked: 6, done: 3, sales: 48600, profit: 12400, withoutProfit: 1, rewardsPaid: 500, waiting: 2, reward: 500, top: [{ id: 10, title: "Rohan turns 30", thumbnailUrl: art("birthday"), asked: 4, done: 2, sales: 31400 }], rewardsDue: [{ partyOrderId: 61, amount: 500, hostName: "Rohan V", hostPhone: "+911", title: "Rohan turns 30", partyValue: 17200 }] };
const browser = await chromium.launch({ headless: true });
async function open(path, width, { role = "CUSTOMER", signedIn = true, menuList = menus, reward = 500, eligible = false } = {}) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: 9, name: "Sample", role, isAdmin: false, isSuperUser: role === "SUPER_ADMIN", locations: [location], defaultLocation: location, phone: "+910000004670", customerCompany: { id: 1, name: "Sample Company", active: true } }, sent = [];
  await context.addInitScript(({ profile, location, signedIn }) => { if (signedIn) localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(location)); }, { profile, location, signedIn });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") sent.push({ method, p, body: request.headers()["content-type"]?.includes("json") ? request.postDataJSON() : request.postData() });
    const type = url.searchParams.get("type");
    const json = p === "/auth/me" ? profile : p.startsWith("/api/locations") ? [location] : p === "/api/hall-of-happiness/config" ? { enabled: true }
      : p === "/api/wall/posts" ? { posts: type ? posts.filter(x => x.eventType === type) : posts, types: ["Birthday", "Housewarming"], more: false } : p === "/api/wall/posts/10" ? posts[0]
        : /\/love$/.test(p) ? { liked: method === "PUT", likes: method === "PUT" ? 129 : 128 } : p === "/api/wall/party-menus" ? { menus: menuList, reward }
          : p === "/api/admin/wall/menus" ? (method === "GET" ? { menus: menus.map(m => ({ ...m, active: m.id < 3 })), reward } : menus) : p === "/api/admin/wall/results" ? results
            : p === "/api/hall-of-happiness/my/blocks" ? { count: 0 } : p.endsWith("/eligibility") ? { eligible } : p === "/party-order/create" ? { id: 77 }
              : p === "/party-order/my-orders" ? (eligible ? [{ id: 50, status: "COMPLETED", eventType: "Birthday", eventDateTime: "2026-12-20T19:00:00", createdAt: "2026-12-01T00:00:00Z" }] : []) : p === "/wallet/balance" ? { balance: 0 } : [];
    return route.fulfill({ status: method === "POST" && p === "/api/wall/seen" ? 204 : 200, ...(p === "/api/wall/seen" ? {} : { json }), headers });
  });
  const page = await context.newPage(), problems = []; page.on("pageerror", error => problems.push(error.message));
  await page.goto(origin + path);
  return { page, context, sent, problems };
}
const fits = async (page, name) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name} is wider than the screen`);
// Every button and link can be hit with a thumb.
const tappable = async (root, name) => { const small = await root.evaluate(el => [...el.querySelectorAll("button, a")].filter(b => b.offsetParent && b.closest("p") === null).map(b => [b.textContent.trim() || b.getAttribute("aria-label"), Math.round(b.getBoundingClientRect().height)]).filter(([, h]) => h < 43)); assert.deepEqual(small, [], `${name}: too small to tap`); };
const shot = (page, name, full = true) => page.screenshot({ path: `${out}/${name}.png`, fullPage: full, animations: "disabled" });
try {
  for (const width of [320, 360, 390, 1280]) {
    const wall = await open("/wall-of-happiness", width), feed = wall.page.getByTestId("wall-page"), first = feed.getByTestId("wall-post").first();
    await first.getByRole("heading", { name: "Rohan turns 30" }).waitFor(); await feed.getByText("₹249 a guest, 40 guests").waitFor(); await feed.getByText("Get on the wall:").waitFor();
    assert.equal(await feed.getByTestId("wall-post").count(), 2); await first.locator("img").evaluateAll(all => Promise.all(all.map(i => i.decode())));
    await fits(wall.page, "Wall"); await tappable(feed, "Wall"); await shot(wall.page, `${width}-wall`);
    // The next photo, love, and taking it back.
    await first.locator(".wl-strip").evaluate(el => el.scrollTo({ left: el.clientWidth, behavior: "instant" })); await first.getByText("2 of 3").waitFor();
    const love = first.getByRole("button", { name: "Love Rohan turns 30" }); await love.click(); await first.getByText("129").waitFor(); assert.equal(await love.getAttribute("aria-pressed"), "true"); await love.click(); await first.getByText("128").waitFor();
    await feed.getByRole("button", { name: "Housewarming", exact: true }).click(); await wall.page.waitForFunction(() => document.querySelectorAll("[data-testid=wall-post]").length === 1);
    assert(wall.sent.some(s => s.p === "/api/wall/seen" && s.body.ids.join() === "10,20" && !s.body.booking), "Viewers are counted");
    await feed.getByRole("button", { name: "All", exact: true }).click(); await first.getByRole("button", { name: /More about/ }).click(); await wall.page.getByRole("button", { name: "Report photo" }).waitFor(); await wall.page.keyboard.press("Escape");
    // Book the same party.
    await first.getByRole("link", { name: "Book this party" }).click(); let plan = wall.page.getByTestId("party-planner");
    await plan.getByText("Like Rohan turns 30").waitFor(); assert(wall.sent.some(s => s.p === "/api/wall/seen" && s.body.booking), "The tap on Book is counted");
    assert.equal(await plan.getByRole("button", { name: "Live Dosa Counter", exact: true }).getAttribute("aria-pressed"), "true"); await plan.getByText("We'll send the price").waitFor(); await shot(wall.page, `${width}-book-same`); assert.deepEqual(wall.problems, []); await wall.context.close();

    // A fresh party: the total follows guests, menu and extras, by sliding, tapping and typing.
    const party = await open("/new-party-order", width); plan = party.page.getByTestId("party-planner"); const bar = plan.locator(".pp-bar");
    await bar.getByText("₹9,960").waitFor(); await plan.getByRole("button", { name: /Birthday cake/ }).click(); await bar.getByText("₹11,160").waitFor(); await bar.getByText("₹279 a guest, all in").waitFor();
    await plan.getByRole("button", { name: "5 more guests" }).click(); await bar.getByText("₹12,405").waitFor(); await plan.getByRole("slider").fill("60"); await bar.getByText("₹16,140").waitFor();
    const guests = plan.getByRole("textbox", { name: "How many guests?" }); await guests.fill("8"); await bar.getByRole("button").click(); await plan.getByText("Parties start at 10 guests.").waitFor(); await plan.getByText("Pick a day and a time.").waitFor();
    await guests.fill("40"); await plan.getByRole("button", { name: /Grand feast/ }).click(); await bar.getByText("₹17,160").waitFor(); await plan.locator(".pp-days button").nth(1).click(); await plan.getByRole("button", { name: "Dinner, 7 PM" }).click(); await plan.getByRole("textbox", { name: /Where/ }).fill("Block 2, Flat 301");
    await fits(party.page, "Party"); await tappable(plan, "Party"); await shot(party.page, `${width}-party`); await bar.getByRole("button", { name: "Book a party" }).click(); await party.page.getByText("Your request is in").waitFor();
    const body = party.sent.find(s => s.p === "/party-order/create").body; assert.match(body.eventDateTime, /^\d{4}-\d\d-\d\dT19:00:00$/); assert.deepEqual([body.menuId, body.extraIds, body.numberOfPeople, body.venue], [3, [4], 40, "Block 2, Flat 301"]);
    await shot(party.page, `${width}-party-done`); assert.deepEqual(party.problems, []); await party.context.close();

    // Share a finished party, with a photo bigger than the server takes.
    const share = await open("/wall-of-happiness", width, { eligible: true }); await share.page.getByRole("button", { name: "Get on the wall" }).click(); const form = share.page.getByTestId("share-party"), send = form.getByRole("button", { name: "Send for approval" });
    assert.equal(await send.isDisabled(), true); const big = await share.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 3200; c.height = 2400; const x = c.getContext("2d"); x.fillStyle = "#a8132f"; x.fillRect(0, 0, 3200, 2400); return c.toDataURL("image/png").split(",")[1]; });
    await form.locator("input[type=file]").setInputFiles([{ name: "one.png", mimeType: "image/png", buffer: Buffer.from(big, "base64") }, { name: "two.png", mimeType: "image/png", buffer: Buffer.from(big, "base64") }]); await form.getByAltText("Photo 2").waitFor();
    assert.equal(await form.getByAltText("Photo 1").evaluate(async i => { await i.decode(); return i.naturalWidth; }), 2000, "Photos are made smaller");
    await form.getByLabel("Name your party").fill("Rohan turns 30"); await form.getByLabel("Say something").fill("What a day"); await form.getByText("Tick that everyone agreed.").waitFor(); await form.getByRole("checkbox", { name: /Everyone in the photos agreed/ }).check(); await form.getByText("₹500").waitFor();
    const box = await form.boundingBox(); assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 781, "The form fits the screen"); await shot(share.page, `${width}-share`, false); await send.click(); await form.waitFor({ state: "hidden" });
    const upload = String(share.sent.find(s => s.p.endsWith("/orders/50/photos")).body); for (const part of [/name="title"\r\n\r\nRohan turns 30/, /name="showMenu"\r\n\r\ntrue/, /name="consent"\r\n\r\ntrue/]) assert.match(upload, part); assert.deepEqual(share.problems, []); await share.context.close();

    const boss = await open("/admin/party-menus", width, { role: "SUPER_ADMIN" }), prices = boss.page.getByTestId("party-menus"); await prices.getByText("Reward for hosts").waitFor(); await fits(boss.page, "Prices"); await shot(boss.page, `${width}-prices`);
    const item = prices.locator(".pa-item").nth(1); await item.getByLabel("₹ a guest").fill("260"); await item.getByRole("button", { name: "Save" }).click(); await boss.page.getByText("Saved.").waitFor(); assert.equal(boss.sent.find(s => s.p === "/api/admin/wall/menus").body.price, 260); await boss.context.close();
    const report = await open("/admin/wall-results", width, { role: "SUPER_ADMIN" }), main = report.page.getByTestId("wall-results"); await main.getByText("₹48,600").waitFor(); await fits(report.page, "Results"); await shot(report.page, `${width}-results`);
    await main.getByRole("button", { name: "Pay ₹500" }).click(); assert.equal(report.sent.filter(s => s.p.endsWith("/pay")).length, 0, "Nothing is paid on the first tap"); await main.getByRole("button", { name: "Yes, pay ₹500" }).click(); await report.page.getByText("Paid into the host's wallet.").waitFor(); assert.deepEqual(report.problems, []); await report.context.close();
    console.log("Wall of Happiness passed: " + width);
  }
  // With no menu switched on there is no price to show, and a visitor's plan is kept while they sign in.
  const guest = await open("/new-party-order", 390, { signedIn: false, menuList: [], reward: 0 }), plan = guest.page.getByTestId("party-planner"); await plan.getByText("What would you like to eat?").waitFor(); assert.equal(await plan.getByText("₹", { exact: false }).filter({ hasNotText: "Budget" }).count(), 0, "No invented price");
  await plan.getByRole("button", { name: "Veg Biryani" }).click(); await plan.locator(".pp-days button").first().click(); await plan.getByRole("button", { name: "Lunch, 1 PM" }).click(); await shot(guest.page, "390-party-no-menus"); await plan.getByRole("button", { name: "Book a party" }).click(); await guest.page.waitForURL(/\/login/);
  assert.equal(guest.sent.length, 0); await guest.page.goBack(); await plan.waitFor(); assert.equal(await plan.getByRole("button", { name: "Veg Biryani" }).getAttribute("aria-pressed"), "true", "The plan is still there"); await guest.context.close();
} finally { await browser.close(); }
