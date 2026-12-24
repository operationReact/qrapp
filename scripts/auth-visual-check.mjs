import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const out = process.env.SCREENSHOT_DIR;
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const [width, height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[1440,900]]) {
    const context = await browser.newContext({
      viewport: {width,height}, deviceScaleFactor: 1,
      locale: "en-IN", timezoneId: "Asia/Kolkata", colorScheme: "light",
      serviceWorkers: "block", reducedMotion: "reduce"
    });
    try {
      await context.route("https://accounts.google.com/gsi/client", route => route.fulfill({
        contentType:"application/javascript",
        body:`window.google={accounts:{id:{initialize(config){window.__googleConfig=config},renderButton(host,options){const button=document.createElement("button");button.type="button";button.setAttribute("aria-label","Continue with Google");button.textContent=options?.type==="icon"?"G":"Continue with Google";button.style.cssText="background:white;color:#333;border:1px solid #dadce0;border-radius:4px;width:"+(options?.type==="icon"?"44px":"100%")+";height:"+(options?.type==="icon"?"44px":"40px")+";font:500 14px Arial";button.onclick=()=>window.__googleConfig.callback({credential:"fixture-not-a-real-token"});host.append(button)}}}}`
      }));
      await context.route("https://api.broandbro.in/**", async route => {
        const path = new URL(route.request().url()).pathname;
        const cors = {"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
        if (route.request().method() === "OPTIONS") return route.fulfill({status:204,headers:cors});
        const data = path === "/auth/me" ? {id:500,role:"CUSTOMER",name:"Visual Customer",phone:"+919876543210",defaultLocation:null,customerCompany:null}
          : path === "/auth/google/challenge"
          ? {enabled:true,clientId:"visual-fixture.apps.googleusercontent.com",nonce:"fixture"}
          : path === "/auth/google/exchange"
            ? {status:"mobile_verification_required",ticket:"visual-test-ticket",name:"Visual Customer"}
          : path === "/auth/login/request-otp" ? {success:true,message:"Code sent"}
          : path === "/api/locations/public"
          ? [{id:1,name:"Meenakshi Towers",active:true},{id:2,name:"Mindspace",active:true}]
          : path === "/api/locations/public/search"
            ? {content:[{id:1,name:"Meenakshi Towers",active:true},{id:2,name:"Mindspace",active:true}],totalElements:2,page:0,hasNext:false}
          : path === "/api/locations/1/customer-companies"
            ? [{id:10,name:"Example Company",active:true}]
            : path === "/api/locations/2/customer-companies"
              ? [{id:20,name:"Other Company",active:true}] : [];
        await route.fulfill({json:data,headers:cors});
      });
      const page = await context.newPage();
      const prefix = width + "x" + height;
      async function capture(name) {
        await page.evaluate(() => document.fonts.ready);
        await page.locator("body").evaluate(el => {
          if (el.scrollWidth > window.innerWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1)
            throw new Error("Horizontal layout overflow");
        });
        const shot = await page.screenshot({path: out + "/" + prefix + "-" + name + ".png", fullPage:true, animations:"disabled", caret:"hide"});
        // PNG header: width and height. A review record needs these.
        console.log("Captured " + prefix + "-" + name + " " + shot.readUInt32BE(16) + "x" + shot.readUInt32BE(20));
      }
      await page.goto(origin + "/login");
      // Current login starts with an account-type chooser; historical bases
      // may still open the customer form directly.
      const customerPortal = page.getByRole("button", {name:/^(Customer Login|Order Food)\b/});
      const welcomeHeading = page.getByRole("heading",{name:"Welcome back",exact:true});
      await customerPortal.or(welcomeHeading).first().waitFor();
      if (await customerPortal.isVisible()) {
        await customerPortal.click();
      }
      await welcomeHeading.waitFor();
      const passwordButton = page.getByRole("button",{name:/^sign in$/i});
      await passwordButton.waitFor();
      if (process.env.EXPECT_NEW_AUTH === "1") {
        await page.getByRole("button",{name:"Continue with Google",exact:true}).waitFor();
        await capture("login-password-google");
        assert.equal(await page.getByRole("button",{name:"Continue with WhatsApp",exact:true}).count(),0,"Standalone OTP sign-in must be absent");
        await page.getByRole("button",{name:"Continue with Google",exact:true}).click();
        // Social identity is provisional: choose a food court, browse first,
        // and verify the WhatsApp number only at checkout.
        // Verify the identity contract separately from the dialog's decorative markup.
        await page.waitForFunction(()=> {
          const identity = JSON.parse(sessionStorage.getItem("bb-social-link-v1")||"null");
          return identity?.ticket === "visual-test-ticket" && identity?.provider === "Google" && identity?.locationConfirmed === false;
        });
        const chooser = page.getByRole("dialog",{name:"Choose your food court"});
        await chooser.waitFor();
        assert.equal(await chooser.getByPlaceholder("10-digit mobile number").count(),0,"Do not request a phone number before checkout");
        const firstCourt = chooser.getByRole("button",{name:/Meenakshi Towers/});
        const secondCourt = chooser.getByRole("button",{name:/Mindspace/});
        await firstCourt.waitFor();
        await secondCourt.waitFor();
        // Verify the scrollable list works even on the shortest supported display.
        await secondCourt.click();
        assert.equal(await secondCourt.getAttribute("aria-pressed"),"true");
        await firstCourt.click();
        assert.equal(await firstCourt.getAttribute("aria-pressed"),"true");
        const continueButton = chooser.getByRole("button",{name:"Continue to menu",exact:true});
        assert(await continueButton.isEnabled(),"Selected food court must enable Continue");
        // The fixed dialog was captured at a 6px document scroll offset on 320px.
        // Reset both scroll surfaces before the same full-page capture on base and head.
        // Keep the strict pixel comparison and all 48 screenshot states unchanged.
        await page.evaluate(() => document.fonts.ready);
        await chooser.evaluate(el => {
          const body = el.querySelector(".bb-social-location-body");
          if (body) body.scrollTop = 0;
          window.scrollTo({top:0,left:0,behavior:"instant"});
          document.documentElement.scrollTop = 0;
        });
        await page.waitForFunction(() => window.scrollY === 0);
        await chooser.evaluate(el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const dialogRect = await chooser.boundingBox();
        const continueRect = await continueButton.boundingBox();
        assert(dialogRect && continueRect && dialogRect.y >= -1 && dialogRect.y+dialogRect.height <= height+1,"Food court dialog must fit viewport");
        assert(continueRect.y >= dialogRect.y && continueRect.y+continueRect.height <= dialogRect.y+dialogRect.height+1,"Continue must fit inside the dialog");
        await capture("login-google-location");
        const menu = page.waitForRequest(req => { const url = new URL(req.url()); return url.pathname === "/menu" && url.searchParams.get("locationId") === "1"; });
        await chooser.getByRole("button",{name:"Continue to menu",exact:true}).click();
        await chooser.waitFor({state:"hidden"});
        await menu;
        await page.waitForFunction(()=>JSON.parse(localStorage.getItem("active-location")||"null")?.id===1);
        const identity = await page.evaluate(()=>JSON.parse(sessionStorage.getItem("bb-social-link-v1")||"null"));
        assert.equal(identity?.locationConfirmed,true);
        assert.equal(identity?.ticket,"visual-test-ticket");
        assert.equal(identity?.provider,"Google");
        assert.equal(await page.evaluate(()=>Boolean(JSON.parse(localStorage.getItem("user")||"null")?.token)),false,"Browsing must not create a full customer session");
        // Reset fixture state so registration and password-login checks remain independent.
        await page.evaluate(()=>{sessionStorage.clear();localStorage.clear();});
        await page.goto(origin + "/login");
        await page.getByRole("button",{name:/^(Customer Login|Order Food)\b/}).click();
        await welcomeHeading.waitFor();
      }
      await passwordButton.waitFor();
      await page.getByPlaceholder("10-digit mobile number").waitFor();
      await page.getByRole("link",{name:/create an account/i}).waitFor({state:"visible"});
      await page.waitForTimeout(200);
      await capture("login");
      await page.goto(origin + "/register");
      await page.getByRole("heading",{name:"Find your food court"}).waitFor();
      // Short lists are radio rows. Earlier versions, and long lists, open a box first.
      const choose = async (row, opener) => { await row.or(opener).first().waitFor(); if (await row.count()) return row; await opener.click(); return null; };
      const location = page.getByRole("radio",{name:"Meenakshi Towers",exact:true}).or(page.getByPlaceholder("Choose a location")).first();
      await location.waitFor();
      await capture("registration-location");
      const locationRow = await choose(page.getByRole("radio",{name:"Meenakshi Towers",exact:true}), page.getByPlaceholder("Choose a location"));
      if (locationRow) await locationRow.check(); else await page.getByRole("option",{name:"Meenakshi Towers",exact:true}).click();
      const company = page.getByPlaceholder(/^(Search Customer Company|Choose your company)$/);
      const companyRow = await choose(page.getByRole("radio",{name:"Example Company",exact:true}), company);
      const companyChoice = companyRow || page.getByRole("option",{name:"Example Company",exact:true});
      await companyChoice.waitFor();
      await capture("registration-company-dropdown");
      if (companyRow) await companyRow.check(); else await companyChoice.click();
      await page.getByRole("button",{name:"Continue",exact:true}).click();
      await page.getByRole("heading",{name:"Create your account",exact:true}).waitFor();
      await page.getByPlaceholder("Your Name").waitFor();
      if (process.env.EXPECT_FIXED_REGISTRATION === "1") {
        await page.getByPlaceholder("Create your password").waitFor();
        for (const id of ["registration-mobile", "registration-password"]) {
          const geometry = await page.locator("#" + id).evaluate(input => {
            const group = input.closest('[data-slot="input-group"]');
            const style = getComputedStyle(input);
            const outer = getComputedStyle(group);
            const a = input.getBoundingClientRect(), b = group.getBoundingClientRect();
            return {background:style.backgroundColor, border:style.borderTopWidth,
              outerBorder:outer.borderTopWidth, inside:a.top >= b.top - 1 && a.bottom <= b.bottom + 1,
              height:b.height};
          });
          assert.equal(geometry.background, "rgba(0, 0, 0, 0)", id + " inner input must be transparent");
          assert.equal(geometry.border, "0px", id + " inner input must not draw a border");
          assert.equal(geometry.outerBorder, "1px", id + " group owns the border");
          assert(geometry.inside && geometry.height >= 48, id + " must fit the touch target");
        }
      }
      await capture("registration-details");
      await page.getByRole("button",{name:/Celebrate with Bro & Bro/}).click();
      await capture("registration-optional-dates");
      if (process.env.EXPECT_NEW_AUTH === "1") {
        await page.evaluate(() => localStorage.setItem("user",JSON.stringify({id:500,role:"CUSTOMER",token:"visual-fixture-token",name:"Visual Customer"})));
        await page.reload();
        await page.getByRole("heading",{name:"Choose your workplace",exact:true}).waitFor();
        await page.getByRole("status").filter({hasText:"WhatsApp number verified"}).waitFor();
        await page.locator("#required-location option[value=\"1\"]").waitFor({state:"attached"});
        await page.locator("#required-location").selectOption("1");
        await page.locator("#required-company option[value=\"10\"]").waitFor({state:"attached"});
        await page.locator("#required-company").selectOption("10");
        await capture("required-workplace-profile");
        await page.locator("#required-location").selectOption("2");
        await page.locator("#required-company").locator('option[value="20"]').waitFor({state:"attached"});
        assert.equal(await page.locator("#required-company").inputValue(),"","Changing location must clear company");
      }
      console.log("Auth layout checks and screenshots: " + prefix);
    } catch (error) {
      for (const failedPage of context.pages()) {
        console.error("Visual regression failed:", failedPage.url(), await failedPage.locator("body").innerText().catch(()=>"<body unavailable>"));
        await failedPage.screenshot({path:out+"/"+width+"x"+height+"-failure.png",fullPage:true}).catch(()=>{});
      }
      throw error;
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
