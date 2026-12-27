import { chromium } from "playwright";
import { mkdir, readFile, stat } from "node:fs/promises";
import assert from "node:assert/strict";
// Looks at the wall, books a party from a post, shares a party, looks after the wall, and sets menus as the super admin. No real API is called.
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
async function open(path, width, { role = "CUSTOMER", signedIn = true, menuList = menus, reward = 500, eligible = false, extra = () => undefined } = {}) {
  const touch = width < 800, context = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: touch, isMobile: touch, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce", serviceWorkers: "block" });
  const profile = { id: 9, name: "Sample", role, isAdmin: false, isSuperUser: role === "SUPER_ADMIN", locations: [location], defaultLocation: location, phone: "+910000004670", customerCompany: { id: 1, name: "Sample Company", active: true } }, sent = [];
  await context.addInitScript(({ profile, location, signedIn }) => { if (signedIn) localStorage.setItem("user", JSON.stringify({ ...profile, info: profile, token: "fixture-not-a-real-token" })); localStorage.setItem("active-location", JSON.stringify(location)); }, { profile, location, signedIn });
  await context.route("https://api.broandbro.in/**", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method(), headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (method !== "GET") sent.push({ method, p, body: request.headers()["content-type"]?.includes("json") ? request.postDataJSON() : request.postData() });
    const letterhead = { pdf: "letterhead.pdf", word: "letterhead.docx", preview: "preview.png" }[p.split("/api/admin/letterhead/")[1]];
    if (letterhead) return route.fulfill({ body: await readFile(`${process.env.LETTERHEAD_DIR || new URL("../backend/src/main/resources/letterhead", import.meta.url).pathname}/${letterhead}`), contentType: letterhead.endsWith("png") ? "image/png" : "application/octet-stream", headers });
    const type = url.searchParams.get("type");
    const json = extra(method, p, url, request) ?? (p === "/auth/me" ? profile : p.startsWith("/api/locations") ? [location] : p === "/api/hall-of-happiness/config" ? { enabled: true }
      : p === "/api/wall/posts" ? { posts: type ? posts.filter(x => x.eventType === type) : posts, types: ["Birthday", "Housewarming"], more: false } : p === "/api/wall/posts/10" ? posts[0]
        : /\/love$/.test(p) ? { liked: method === "PUT", likes: method === "PUT" ? 129 : 128 } : p === "/api/wall/party-menus" ? { menus: menuList, reward }
          : p === "/api/admin/wall/menus" ? (method === "GET" ? { menus: menus.map(m => ({ ...m, active: m.id < 3 })), reward } : menus) : p === "/api/admin/wall/results" ? results
            : p === "/api/hall-of-happiness/my/blocks" ? { count: 0 } : p.endsWith("/eligibility") ? { eligible } : p === "/party-order/create" ? { id: 77 }
              : p === "/party-order/my-orders" ? (eligible ? [{ id: 50, status: "COMPLETED", eventType: "Birthday", eventDateTime: "2026-12-20T19:00:00", createdAt: "2026-12-01T00:00:00Z" }] : []) : p === "/wallet/balance" ? { balance: 0 } : []);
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
    assert.equal(await feed.getByTestId("wall-post").count(), 2); await first.locator(".wl-strip img").first().evaluate(i => i.decode());
    await fits(wall.page, "Wall"); await tappable(feed, "Wall"); await shot(wall.page, `${width}-wall`);
    // The next photo, love, and taking it back.
    await first.locator(".wl-strip").evaluate(el => el.scrollTo({ left: el.clientWidth, behavior: "instant" })); await first.getByText("2 of 3").waitFor();
    const love = first.getByRole("button", { name: "Love Rohan turns 30" }); await love.click(); await first.getByText("129").waitFor(); assert.equal(await love.getAttribute("aria-pressed"), "true"); await love.click(); await first.getByText("128").waitFor();
    await feed.getByRole("button", { name: "Housewarming", exact: true }).click(); await wall.page.waitForFunction(() => document.querySelectorAll("[data-testid=wall-post]").length === 1);
    assert(wall.sent.some(s => s.p === "/api/wall/seen" && s.body.ids.join() === "10,20" && !s.body.booking), "Viewers are counted");
    await feed.getByRole("button", { name: "All", exact: true }).click(); await first.getByRole("button", { name: /More about/ }).click(); await wall.page.getByRole("button", { name: "Report photo" }).waitFor(); await wall.page.keyboard.press("Escape");
    // Book the same party.
    await first.getByRole("link", { name: "Book this party" }).click(); let plan = wall.page.getByTestId("party-planner");
    await plan.getByText("Like Rohan turns 30").waitFor(); assert(wall.sent.some(s => s.p === "/api/wall/seen" && s.body.booking), "The tap on Book is counted"); assert.equal(await plan.getAttribute("data-event"), "birthday"); await shot(wall.page, `${width}-book-same`);
    await plan.getByRole("button", { name: "Start planning" }).click(); assert.equal(await plan.getByLabel("Number of guests").inputValue(), "40"); await plan.getByRole("button", { name: "They’re all invited" }).click(); assert.equal(await plan.getByRole("button", { name: "Live Dosa Counter", exact: true }).getAttribute("aria-pressed"), "true"); assert.equal(await plan.locator(".pl-bar strong").count(), 0, "No price for own dishes"); assert.deepEqual(wall.problems, []); await wall.context.close();

    // A fresh party: the total follows guests, menu and extras, by sliding, tapping and typing.
    const party = await open("/new-party-order", width); plan = party.page.getByTestId("party-planner"); const bar = plan.locator(".pl-bar"), next = name => plan.getByRole("button", { name, exact: true }).click(), total = text => bar.getByText(text).waitFor();
    await next("Start planning"); await total("₹9,960"); await plan.getByRole("button", { name: "5 more guests" }).click(); await total("₹11,205"); await plan.getByRole("slider").fill("60"); await total("₹14,940"); await plan.getByLabel("Number of guests").fill("40"); await next("They’re all invited");
    await plan.getByRole("button", { name: /Birthday cake/ }).click(); await total("₹11,160"); await total("₹279 a guest, all in"); await plan.getByRole("button", { name: /Grand feast/ }).click(); await total("₹17,160"); await fits(party.page, "Party"); await tappable(plan, "Party"); await shot(party.page, `${width}-party`); await next("That looks delicious");
    await plan.getByRole("button", { name: "Later month" }).click(); await plan.locator(".pl-days button").nth(9).click(); await next("Lock the date"); await plan.getByRole("textbox", { name: /Where/ }).fill("Block 2, Flat 301"); await plan.getByText("We check your date first. You pay nothing today.").waitFor(); await next("Send my party"); await party.page.getByText("Your price is ₹17,160.", { exact: false }).waitFor();
    const body = party.sent.find(s => s.p === "/party-order/create").body; assert.match(body.eventDateTime, /^\d{4}-\d\d-10T19:00:00$/); assert.deepEqual([body.menuId, body.extraIds, body.numberOfPeople, body.venue], [3, [4], 40, "Block 2, Flat 301"]);
    assert.deepEqual(party.problems, []); await party.context.close();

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
    const paper = await open("/admin/letterhead", width, { role: "SUPER_ADMIN" }), sheet = paper.page.getByTestId("letterhead"); await sheet.getByRole("img").waitFor(); await fits(paper.page, "Letterhead"); await tappable(sheet, "Letterhead"); await shot(paper.page, `${width}-letterhead`);
    for (const [name, saved] of [["Download PDF", "BroAndBro-Letterhead.pdf"], ["Download Word file", "BroAndBro-Letterhead.docx"]]) { const [got] = await Promise.all([paper.page.waitForEvent("download"), sheet.getByRole("button", { name }).click()]); assert.equal(got.suggestedFilename(), saved); assert((await stat(await got.path())).size > 10000, saved); }
    assert.deepEqual(paper.problems, []); await paper.context.close(); const clerk = await open("/admin/letterhead", width, { role: "ADMIN" }); await clerk.page.waitForTimeout(600); assert.equal(await clerk.page.getByTestId("letterhead").count(), 0, "Only the super admin sees the letterhead"); await clerk.context.close();
    const report = await open("/admin/wall-results", width, { role: "SUPER_ADMIN" }), main = report.page.getByTestId("wall-results"); await main.getByText("₹48,600").waitFor(); await fits(report.page, "Results"); await shot(report.page, `${width}-results`);
    await main.getByRole("button", { name: "Pay ₹500" }).click(); assert.equal(report.sent.filter(s => s.p.endsWith("/pay")).length, 0, "Nothing is paid on the first tap"); await main.getByRole("button", { name: "Yes, pay ₹500" }).click(); await report.page.getByText("Paid into the host's wallet.").waitFor(); assert.deepEqual(report.problems, []); await report.context.close();
    console.log("Wall of Happiness passed: " + width);
  }
  // With no menu switched on there is no price to show, and a visitor's plan is kept while they sign in.
  const guest = await open("/new-party-order", 390, { signedIn: false, menuList: [], reward: 0 }), plan = guest.page.getByTestId("party-planner"), next = name => plan.getByRole("button", { name, exact: true }).click(); await next("Start planning"); await next("They’re all invited"); assert.equal(await plan.getByText("₹", { exact: false }).count(), 0, "No invented price");
  await plan.getByRole("button", { name: "Veg Biryani" }).click(); await next("That looks delicious"); await plan.getByRole("button", { name: "Later month" }).click(); await plan.locator(".pl-days button").first().click(); await next("Lock the date"); await next("Send my party"); await guest.page.waitForURL(/\/login/);
  assert.equal(guest.sent.length, 0); await guest.page.goto(origin + "/new-party-order"); await plan.getByRole("heading", { name: "Here’s your party" }).waitFor(); await plan.getByText("40 guests").waitFor(); await plan.locator(".pl-card").getByText("Veg Biryani").waitFor(); await guest.context.close();

  // The team's side: check what customers send, add a party of their own, change one, and take one down.
  const shared = (id, status, extra = {}) => ({ id, submissionId: 7, orderId: 50, status, consentStatus: "GRANTED", sourceType: "CUSTOMER", imageUrl: art("birthday"), thumbnailUrl: art("birthday"), title: "Ten years of us", caption: "Biryani till midnight", eventType: "Anniversary", customerName: "Priya", locationId: 1, locationName: "Meenakshi Towers", displayOrder: 0, createdAt: "2026-12-20T10:00:00Z", ...extra });
  const ours = (id, extra = {}) => ({ ...shared(id, "PUBLISHED"), submissionId: null, orderId: null, sourceType: "ADMIN_CURATED", title: null, customerName: null, eventType: null, eventLabel: "Corporate", caption: "Friday team feast", description: "Ninety plates", imageUrl: art("office"), thumbnailUrl: art("office"), ...extra });
  for (const width of [320, 390, 1280]) {
    const photos = [shared(10, "PENDING_REVIEW"), shared(11, "PENDING_REVIEW", { thumbnailUrl: art("feast"), imageUrl: art("feast") }), ours(20), ours(21, { joinsPhotoId: 20 }), ours(30, { caption: "Keys to 604", eventLabel: "Housewarming", imageUrl: art("feast"), thumbnailUrl: art("feast") }), ours(40, { status: "UNPUBLISHED", caption: "Old lunch" })];
    const states = { approve: "APPROVED", publish: "PUBLISHED", unpublish: "UNPUBLISHED", reject: "REJECTED" };
    const team = await open("/admin/hall-of-happiness", width, { role: "SUPER_ADMIN", extra: (method, p, url, request) => {
      const photo = photos.find(one => one.id === Number(p.match(/photos\/(\d+)/)?.[1])), step = p.split("/").pop();
      if (p === "/api/admin/hall-of-happiness") return { content: photos.filter(one => one.status === url.searchParams.get("status")), totalPages: 1 };
      if (p.endsWith("/stats")) return url.searchParams.get("ids").split(",").map(id => ({ id: Number(id), loved: 41, saw: 90, booked: 2 }));
      if (p.endsWith("/curated")) { const form = request.postData() || "", id = 100 + photos.length; photos.push(ours(id, { caption: "Team Diwali", status: form.includes('name="publish"\r\n\r\ntrue') ? "PUBLISHED" : "APPROVED", joinsPhotoId: Number(form.match(/name="joins"\r\n\r\n(\d+)/)?.[1]) || null })); return photos.at(-1); }
      if (photo && states[step]) { photo.status = states[step]; return photo; }
      if (photo && method === "PATCH") return Object.assign(photo, request.postDataJSON());
      if (photo && method === "DELETE") { photos.splice(photos.indexOf(photo), 1); return {}; }
      return undefined;
    } });
    const main = team.page.getByTestId("wall-admin"); await main.getByText("“Biryani till midnight”").waitFor(); assert.equal(await main.locator(".wa-print").count(), 2, "Photos added together are one print"); await main.getByText("2 booked").first().waitFor(); await fits(team.page, "Wall admin"); await tappable(main, "Wall admin"); await shot(team.page, `${width}-team-wall`);
    // One photo is left out and the rest goes up.
    await main.getByRole("button", { name: "Photo 2" }).click(); await main.getByRole("button", { name: "Leave this one out" }).click(); await main.getByRole("button", { name: "Put it on the wall" }).click(); await main.getByText("All caught up").waitFor(); assert.deepEqual([photos[0].status, photos[1].status], ["PUBLISHED", "REJECTED"]); await main.getByRole("button", { name: "Edit Ten years of us" }).waitFor();
    // Add a party with two photos; the second joins the first.
    await main.getByRole("button", { name: "Add a party" }).click(); const studio = team.page.getByTestId("wall-studio"), picture = Buffer.from(await team.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 600; c.height = 700; const x = c.getContext("2d"); x.fillStyle = "#f47b3c"; x.fillRect(0, 0, 600, 700); return c.toDataURL("image/png").split(",")[1]; }), "base64");
    await fits(team.page, "Studio"); await shot(team.page, `${width}-team-add-empty`); assert.equal(await studio.getByRole("button", { name: "Add a photo first" }).isDisabled(), true); await studio.locator("input[type=file]").first().setInputFiles([1, 2].map(n => ({ name: `${n}.png`, mimeType: "image/png", buffer: picture }))); await studio.getByText("1 of 2").waitFor(); await studio.getByLabel("Name this party").fill("Team Diwali"); await studio.getByLabel("Say something about it").fill("Ninety plates in an hour"); await studio.getByRole("button", { name: "Office", exact: true }).click(); await studio.getByRole("button", { name: "Every location" }).click(); await studio.getByRole("button", { name: "Tick that everyone said yes" }).waitFor(); await studio.getByRole("checkbox", { name: /Everyone in the photos said yes/ }).check();
    await fits(team.page, "Studio filled"); await tappable(studio, "Studio"); await shot(team.page, `${width}-team-add`); await studio.getByRole("button", { name: "Hang it on the wall" }).click(); await studio.getByText("It’s on the wall!").waitFor(); const made = team.sent.filter(s => s.p.endsWith("/curated")).map(s => String(s.body)); assert.equal(made.length, 2); assert.doesNotMatch(made[0], /name="joins"/); assert.match(made[1], /name="joins"\r\n\r\n106/); assert.match(made[0], /name="global"\r\n\r\ntrue/); assert.match(made[0], /name="eventLabel"\r\n\r\nCorporate/); await shot(team.page, `${width}-team-hung`);
    // Change its words, keep it at the front, then take it down.
    await studio.getByRole("button", { name: "Back to the wall" }).click(); await main.getByRole("button", { name: "Edit Friday team feast" }).click(); const editor = team.page.getByTestId("wall-editor"); await editor.getByText("41").waitFor(); assert.equal(await editor.getByRole("button", { name: "Nothing changed yet" }).isDisabled(), true); await editor.getByLabel("Party name").fill("Friday feast"); await editor.getByRole("switch", { name: "Keep it at the front" }).check(); await fits(team.page, "Editor"); await tappable(editor, "Editor"); await shot(team.page, `${width}-team-edit`); await editor.getByRole("button", { name: "Save changes" }).click(); await main.getByRole("button", { name: "Edit Friday feast" }).click();
    assert.deepEqual(photos.filter(one => [20, 21].includes(one.id)).map(one => [one.caption, one.displayOrder]), [["Friday feast", -1], ["Friday feast", -1]]); await editor.getByRole("switch", { name: "Show it on the wall" }).uncheck(); await editor.getByRole("button", { name: "Save changes" }).click(); await main.getByRole("button", { name: "Not on the wall, 2" }).click(); await main.getByRole("button", { name: "Edit Friday feast" }).click(); assert.equal(photos.find(one => one.id === 21).status, "UNPUBLISHED");
    await editor.getByRole("button", { name: "Delete for good" }).click(); await team.page.getByRole("alertdialog").getByRole("button", { name: "Delete for good" }).click(); await main.getByRole("button", { name: "Not on the wall, 1" }).waitFor(); assert.equal(photos.some(one => one.id === 20), false); assert.deepEqual(team.problems, []); await team.context.close(); console.log("Wall admin passed: " + width);
  }
} finally { await browser.close(); }
