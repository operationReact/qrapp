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
      await context.route(/https:\/\/(?:thumb|upload)\.wikimedia\.org\//, route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#e4e4e7"/></svg>'}));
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
      await page.goto((process.env.TEST_ORIGIN || "http://127.0.0.1:4173") + "/login");
      await page.locator(".bb-access-premium").waitFor();
      await page.locator(".bb-bites-preview img").evaluate(img => img.decode());
      await page.evaluate(() => document.fonts.ready);
      const chooser = await page.evaluate(() => {
        const get = s => document.querySelector(s);
        const rect = s => get(s).getBoundingClientRect();
        const style = s => getComputedStyle(get(s));
        const customer=rect(".bb-access-customer");
        const [partner,vendor]=[...document.querySelectorAll(".bb-access-business-row")].map(el=>el.getBoundingClientRect());
        const within = r=>r.left>=-1&&r.right<=innerWidth+1;
        const img=get(".bb-bites-preview img");
        return {overflow:document.documentElement.scrollWidth>innerWidth+1,visible:[customer,partner,vendor].every(within),image:img.naturalWidth>0,customerBg:style(".bb-access-customer").backgroundColor,customerGradient:style(".bb-access-customer").backgroundImage,sideBySide:Math.abs(partner.top-vendor.top)<2&&partner.right<=vendor.left,customerPriority:customer.width>partner.width&&customer.bottom<=partner.top,targets:[customer,partner,vendor].every(r=>r.height>=44)};
      });
      assert(!chooser.overflow&&chooser.visible&&chooser.image&&chooser.sideBySide&&chooser.customerPriority&&chooser.targets,JSON.stringify(chooser));
      assert(chooser.customerBg==="rgb(229, 29, 49)"||chooser.customerGradient.includes("rgb(229, 29, 49)"),"Customer CTA must retain brand red");
      await page.screenshot({path:out+"/"+width+"x"+height+"-account-selection.png",fullPage:true,animations:"disabled",caret:"hide"});

      const preview=page.locator(".bb-bites-preview");
      const initial=await preview.getAttribute("data-story-id");
      await page.getByRole("heading",{name:"Choose account type",exact:true}).waitFor({state:"attached"});
      await page.getByRole("heading",{name:"Did you know?",exact:true}).waitFor();
      await preview.getByRole("heading",{level:3}).waitFor();
      assert.ok((await preview.locator(".bb-bites-inline-fact").innerText()).length>60);
      assert.equal(await page.getByRole("dialog").count(),0);
      assert.equal(await page.getByRole("button",{name:"Play food stories"}).count(),1);
      await page.getByRole("button",{name:"Next food story",exact:true}).click();
      assert.notEqual(await preview.getAttribute("data-story-id"),initial);
      await page.getByRole("button",{name:"Previous food story",exact:true}).click();
      assert.equal(await preview.getAttribute("data-story-id"),initial);
      await page.getByText("Sources & credits",{exact:true}).click();
      await page.getByRole("link",{name:/Read more:/}).waitFor();
      await page.getByText("Sources & credits",{exact:true}).click();
      const primary=await page.locator(".bb-access-customer").boundingBox();
      const scene=await preview.boundingBox();
      assert(primary.y+primary.height<=height,"Customer login should be above the fold");
      if(width<900)assert(primary.y+primary.height<=scene.y,"Customer access precedes optional discovery");
      else assert(primary.x+primary.width<=scene.x,"Business access sits left of discovery");
      for(let i=0;i<13;i++) {
        const bounds=await page.evaluate(()=>{const photo=document.querySelector(".bb-bites-photo").getBoundingClientRect();const fact=document.querySelector(".bb-dyk-story .bb-bites-inline-fact").getBoundingClientRect();const title=document.querySelector(".bb-dyk-story-heading").getBoundingClientRect();const nav=document.querySelector(".bb-bites-nav").getBoundingClientRect();const card=document.querySelector(".bb-bites-preview").getBoundingClientRect();const cta=document.querySelector(".bb-access-customer").getBoundingClientRect();return {photoClear:photo.right<=title.left+1&&photo.height>=60,readable:fact.top>=Math.max(photo.bottom,title.bottom)-1&&fact.bottom<=nav.top+1&&fact.left>=card.left-1&&fact.right<=card.right+1,aboveFold:cta.bottom<=innerHeight+1,overflow:document.documentElement.scrollWidth>innerWidth+1};});
        assert(bounds.photoClear&&bounds.readable&&bounds.aboveFold&&!bounds.overflow,JSON.stringify(bounds));
        await page.getByRole("button",{name:"Next food story",exact:true}).click();
      }
      if(width===390){
        await page.clock.install();
        await page.getByRole("button",{name:"Play food stories"}).click();
        await page.locator(".bb-access-brand").click();
        await page.mouse.move(0,0);
        await page.locator(".bb-bites").scrollIntoViewIfNeeded();
        await page.waitForFunction(()=>document.querySelector(".bb-bites-progress .is-running"));
        const before=await preview.getAttribute("data-story-id");
        const ms=Number(await preview.getAttribute("data-reading-ms"));
        await page.clock.fastForward(ms+100);
        assert.notEqual(await preview.getAttribute("data-story-id"),before);
        await page.getByRole("button",{name:"Pause food stories"}).click();
        const paused=await preview.getAttribute("data-story-id");
        await page.clock.fastForward(40000);
        assert.equal(await preview.getAttribute("data-story-id"),paused);
      }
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
