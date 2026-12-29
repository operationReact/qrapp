// Company documents: who sees it, adding papers, who signs, on phone and laptop. Every person and paper here is made up.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173", out = process.env.SCREENSHOT_DIR || "company-documents"; await mkdir(out, { recursive: true });
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS" };
const svg = (body, width = 600, height = 200) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`, url = (text) => `data:image/svg+xml,${encodeURIComponent(text)}`;
const inked = url(svg('<rect width="600" height="200" fill="#fff"/><path d="M20 130C90 20 130 20 120 110S190 60 220 110s60-50 90 0 80-60 260-30" fill="none" stroke="#141826" stroke-width="8"/>'));
const card = svg('<rect width="600" height="380" fill="#bcd6ea"/><text x="40" y="80" font-size="34" font-family="sans-serif">SAMPLE CARD</text>', 600, 380), day = (n) => new Date(Date.now() + n * 864e5 + 198e5).toISOString().slice(0, 10); // The date in India, as the page counts it.
const paper = (id, category, title, more) => ({ id, category, title, directorId: null, expiresOn: null, fileName: `${title}.pdf`, contentType: "application/pdf", size: 240000, addedAt: "2026-12-28T06:00:00Z", ...more });
const browser = await chromium.launch();
async function look(page, name) { await page.waitForTimeout(350); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`); await page.screenshot({ path: `${out}/${name}.png` }); }

try {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1100], [1280, 800]]) {
    const context = await browser.newContext({ viewport: { width, height }, locale: "en-IN", serviceWorkers: "block", hasTouch: width < 900, isMobile: width < 700 }), sent = [];
    const state = { directors: [], documents: [] };
    await context.addInitScript((user) => localStorage.setItem("user", JSON.stringify(user)), { id: 1, name: "Sample Owner", phone: "+919000000001", role: "SUPER_ADMIN", token: "fixture-not-a-real-token" });
    await context.route("https://api.broandbro.in/**", (route) => {
      const request = route.request(), path = new URL(request.url()).pathname, method = request.method(), give = (json) => route.fulfill({ json, headers });
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (path === "/auth/me") return give({ id: 1, name: "Sample Owner", role: "SUPER_ADMIN" });
      const rest = path.split("/company-documents")[1];
      if (rest === undefined) return give([]);
      if (method === "GET" && !rest) return give(state);
      if (method === "GET") return route.fulfill({ body: card, contentType: "image/svg+xml", headers });
      const body = request.postDataBuffer()?.toString("latin1") || "", value = (name) => body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1]; sent.push([method, rest, body]);
      if (rest === "/directors") { state.directors.push({ id: state.directors.length + 1, name: value("name"), title: value("title"), signature: body.includes('name="signature"') ? inked : null, signs: false, agreedAt: null }); return give({ id: 1 }); }
      if (rest.endsWith("/sign")) { state.directors.forEach((item) => { item.signs = rest.includes(`/${item.id}/`); }); return give({ id: 1, agreements: true }); }
      if (method === "POST" && value("title") === "Lease" && !state.failed) { state.failed = true; return route.fulfill({ status: 400, json: { message: "file_type" }, headers }); }
      if (method === "POST") { state.documents.unshift(paper(100 + state.documents.length, value("category"), value("title"), { directorId: Number(value("directorId")) || null, expiresOn: value("expiresOn") || null })); return give({ id: 1 }); }
      if (method === "DELETE") { state.documents = state.documents.filter((item) => `/${item.id}` !== rest); return route.fulfill({ status: 204, headers }); }
      return give({ id: 1 });
    });
    const page = await context.newPage(); page.on("pageerror", (error) => { console.error(error); process.exitCode = 1; });
    await page.goto(`${origin}/admin/company-documents`); await page.getByRole("button", { name: "Add a director and their signature" }).waitFor(); await page.waitForTimeout(1000); await look(page, `${width}-1-empty`);
    // Two directors with signatures; one signs only after they have agreed.
    const ink = { name: "sign.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") };
    for (const [name, start] of [["SAMPLE DIRECTOR ONE", "Add a director and their signature"], ["SAMPLE DIRECTOR TWO", "Add director"]]) {
      await page.getByRole("button", { name: start, exact: true }).click(); const save = page.getByRole("button", { name: "Save", exact: true }); await save.click(); await page.getByText("Enter their name.").waitFor();
      await page.getByLabel("Name").fill(name); await page.getByLabel("Signature picture").setInputFiles(ink); if (name.endsWith("ONE")) await look(page, `${width}-2-director`); await save.click(); await page.getByAltText(`Signature of ${name}`).waitFor();
    }
    await page.getByRole("button", { name: "Use for invoices and agreements" }).first().click(); const use = page.getByRole("button", { name: "Use this signature" }); assert.ok(await use.isDisabled()); await page.getByRole("checkbox", { name: "SAMPLE DIRECTOR ONE has agreed to this" }).check(); await look(page, `${width}-3-signer`); await use.click();
    await page.getByText("Signs invoices and agreements", { exact: true }).waitFor(); assert.deepEqual(sent.at(-1).slice(0, 2), ["POST", "/directors/1/sign"]);
    // Several papers together. The one that failed stays on the list and nothing is added twice.
    await page.getByRole("button", { name: "Keep every company paper here" }).click(); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("Choose a file first.").waitFor();
    const pdf = (name) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") }); await page.getByLabel("Choose files").setInputFiles([pdf("FSSAI_licence.pdf"), pdf("IMG_1.pdf")]);
    assert.equal(await page.getByRole("button", { name: "Licence", exact: true }).getAttribute("aria-pressed"), "true", "The type is guessed from the name"); await page.getByRole("button", { name: "Save 2 documents" }).click(); await page.getByText("Give it a name.").waitFor();
    await page.getByLabel("Name").nth(1).fill("Lease"); await page.getByLabel("Valid till").fill(day(20)); await look(page, `${width}-4-add`); await page.getByRole("button", { name: "Save 2 documents" }).click(); await page.getByText("Use a PDF, a photo, or a Word or Excel file.").waitFor();
    assert.equal(await page.locator(".cd-file").count(), 1); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("Expires in 20 days").first().waitFor(); assert.equal(state.documents.length, 2); await page.getByText("2 need renewing").waitFor();
    // A fuller cabinet.
    state.documents.push(paper(1, "IDENTITY", "PAN card, Director One", { directorId: 1, fileName: "card.png", contentType: "image/png" }), paper(2, "REGISTRATION", "LLP incorporation certificate"), paper(3, "TAX", "GST registration certificate"), paper(4, "BANK", "Cancelled cheque"), paper(5, "LICENCE", "Trade licence", { expiresOn: day(-3) }), paper(6, "AGREEMENT", "Kitchen lease agreement", { expiresOn: day(400) }));
    await page.reload(); await page.getByText("Expired").first().waitFor(); assert.match(await page.locator(".cd-papers li").first().innerText(), /Trade licence/, "What has run out comes first"); await page.waitForTimeout(900); await look(page, `${width}-5-list`); await page.getByRole("button", { name: /PAN card/ }).scrollIntoViewIfNeeded(); await look(page, `${width}-6-papers`);
    await page.getByLabel("Search documents").fill("director one"); assert.equal(await page.locator(".cd-papers li").count(), 1, "Found by whose it is"); await page.getByRole("button", { name: /PAN card/ }).click(); await page.locator(".cd-shot img").waitFor(); await look(page, `${width}-7-paper`);
    const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]); assert.equal(saved.suggestedFilename(), "card.png");
    await page.getByRole("button", { name: "Edit", exact: true }).click(); await page.getByLabel("Name").fill("PAN card"); await look(page, `${width}-8-edit`); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("Document saved").first().waitFor(); assert.deepEqual(JSON.parse(sent.at(-1)[2]), { title: "PAN card", category: "IDENTITY", directorId: 1, expiresOn: null });
    await page.getByRole("button", { name: /PAN card/ }).click(); await page.getByRole("button", { name: "Delete" }).click(); assert.equal(state.documents.length, 8, "Asks first"); await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click(); await page.getByText("No document matches that.").waitFor(); assert.equal(state.documents.length, 7);
    await context.close();
  }
  // Nobody else can open it.
  const context = await browser.newContext({ serviceWorkers: "block" }), asked = []; await context.addInitScript((user) => localStorage.setItem("user", JSON.stringify(user)), { id: 2, name: "Sample Admin", phone: "+919000000002", role: "ADMIN", token: "fixture-not-a-real-token" });
  await context.route("https://api.broandbro.in/**", (route) => { asked.push(route.request().url()); return route.fulfill({ json: route.request().url().endsWith("/auth/me") ? { id: 2, name: "Sample Admin", role: "ADMIN" } : [], headers }); });
  const page = await context.newPage(); await page.goto(`${origin}/admin/company-documents`); await page.waitForTimeout(2500); assert.equal(await page.getByRole("heading", { name: "Company documents" }).count(), 0); assert.ok(!asked.some((item) => item.includes("company-documents"))); await context.close();
  console.log("company documents: ok");
} finally { await browser.close(); }
