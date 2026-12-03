import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const [width,height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[1440,900]]) {
    const context = await browser.newContext({ viewport:{width,height}, deviceScaleFactor:1, colorScheme:"light", serviceWorkers:"block", reducedMotion:"reduce" });
    try {
      await context.route("https://accounts.google.com/gsi/client", route => route.fulfill({contentType:"application/javascript",body:`window.google={accounts:{id:{initialize(){},renderButton(host){const button=document.createElement("button");button.type="button";button.textContent="Continue with Google";button.style.cssText="width:100%;height:32px;background:white;border:1px solid #ddd";host.append(button)}}}}`}));
      await context.route("https://appleid.cdn-apple.com/**", route => route.fulfill({contentType:"application/javascript",body:"window.AppleID={auth:{init(){}}}"}));
      await context.route("https://api.broandbro.in/**", async route => {
        const path = new URL(route.request().url()).pathname;
        const headers = {"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
        if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers});
        const data = path === "/auth/google/challenge" ? {enabled:true,clientId:"fixture.apps.googleusercontent.com",nonce:"fixture"} : path === "/auth/apple/challenge" ? {enabled:true,clientId:"fixture",redirectUri:"https://broandbro.in/login",nonce:"fixture",state:"fixture"} : [];
        await route.fulfill({json:data,headers});
      });
      const page = await context.newPage();
      for (const [role,title,icon] of [["Customer","Welcome back","utensils-crossed"],["Partner","Partner login","building-2"],["Vendor","Vendor login","truck"]]) {
        await page.goto((process.env.TEST_ORIGIN || "http://127.0.0.1:4173") + "/login");
        await page.getByRole("button",{name:new RegExp("^" + role + " Login")}).click();
        await page.getByRole("heading",{name:title,exact:true}).waitFor();
        const symbol = page.locator(".bb-role-symbol svg.lucide-" + icon);
        await symbol.waitFor();
        await page.getByPlaceholder("Enter password").waitFor();
        const password = page.getByPlaceholder("Enter password");
        await password.fill("fixture-password");
        await page.getByTitle("Show password").click();
        assert.equal(await password.getAttribute("type"),"text");
        await page.getByTitle("Hide password").click();
        assert.equal(await password.getAttribute("type"),"password");
        await password.fill("");
        if (role === "Customer") {
          await page.getByRole("button",{name:"Continue with Google",exact:true}).waitFor();
          await page.getByRole("button",{name:"Continue with Apple",exact:true}).waitFor();
          await page.getByRole("link",{name:"Create an account"}).waitFor();
          assert(await page.getByRole("button",{name:"Sign in",exact:true}).evaluate(el => el.compareDocumentPosition(document.querySelector(".auth-social-buttons")) & Node.DOCUMENT_POSITION_FOLLOWING));
        } else {
          assert.equal(await page.locator(".auth-social-buttons").count(),0);
          assert.equal(await page.getByRole("link",{name:"Create an account"}).count(),0);
        }
        const layout = await page.evaluate(() => {
          const style = s => getComputedStyle(document.querySelector(s));
          return {overflow:document.documentElement.scrollWidth > innerWidth + 1, headerBg:style(".auth-login-heading").backgroundImage, cardBorder:style(".auth-whatsapp-signin").borderTopWidth, mainCardBorder:style(".auth-login-card").borderTopWidth, fields:[...document.querySelectorAll(".auth-login-form [data-slot=input-group]")].map(el => ({height:el.getBoundingClientRect().height,border:getComputedStyle(el).borderTopWidth,inner:getComputedStyle(el.querySelector("input")).backgroundColor}))};
        });
        assert(!layout.overflow, "horizontal overflow");
        assert.equal(layout.headerBg,"none");
        assert.equal(layout.cardBorder,"0px");
        assert.equal(layout.mainCardBorder,"0px");
        for (const f of layout.fields) {assert(f.height>=48);assert.equal(f.border,"1px");assert.equal(f.inner,"rgba(0, 0, 0, 0)");}
        await page.getByRole("heading",{name:title,exact:true}).focus();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({path:out+"/"+width+"x"+height+"-"+role.toLowerCase()+".png",fullPage:true,animations:"disabled",caret:"hide"});
        await page.getByRole("button",{name:"Change account type",exact:true}).click();
        await page.getByRole("button",{name:/^Customer Login/}).waitFor();
      }
      console.log("Verified customer, partner and vendor at "+width+"x"+height);
    } finally {await context.close();}
  }
} finally {await browser.close();}
