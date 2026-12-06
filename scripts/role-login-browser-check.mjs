import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const out = process.env.SCREENSHOT_DIR;
assert(out, "SCREENSHOT_DIR required");
await mkdir(out, { recursive: true });
async function checkVapour(page, selector) {
 const wisps=page.locator(selector+" .bb-vapour-wisp");
 assert.equal(await wisps.count(),6,"Six independent vapour parcels");
 const results=await wisps.evaluateAll(async elements=>Promise.all(elements.map(async el=>{
  const animation=el.getAnimations().find(a=>a.animationName==="bb-vapour-rise");
  if(!animation)throw Error("Missing vapour animation");
  const timing=animation.effect.getTiming();
  const duration=Number(timing.duration),delay=Number(timing.delay);
  animation.pause();await animation.ready;
  const samples=[];
  for(const phase of [0,.12,.28,.48,.70,.88,.9999]){
   animation.currentTime=delay+duration*(1+phase);
   const style=getComputedStyle(el);
   const m=new DOMMatrix(style.transform);
   samples.push({y:m.f,opacity:Number(style.opacity),scale:Math.hypot(m.a,m.b)});
  }
  animation.play();
  return {duration,delay,samples,infinite:timing.iterations===Infinity};
 })));
 assert.equal(new Set(results.map(r=>r.duration)).size,6,"Use distinct plume lifetimes");
 for(const r of results){
  assert(r.infinite);
  assert(r.samples[0].opacity<.01&&r.samples.at(-1).opacity<.01,"Reset must be invisible");
  assert(Math.max(...r.samples.map(s=>s.opacity))>.75,"Vapour should remain visible");
  for(let i=1;i<r.samples.length;i++){
   assert(r.samples[i].y<r.samples[i-1].y,"No downward motion: "+JSON.stringify(r.samples));
   assert(r.samples[i].scale>=r.samples[i-1].scale-.01,"Vapour cannot collapse");
  }
 }
}
const browser = await chromium.launch({ headless: true });
try {
  for (const [width,height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[1440,900]]) {
    const context = await browser.newContext({ viewport:{width,height}, deviceScaleFactor:1, colorScheme:"light", serviceWorkers:"block", reducedMotion:"reduce" });
    try {
      await context.route(/https:\/\/(?:thumb|upload)\.wikimedia\.org\//, route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#e4e4e7"/></svg>'}));
      await context.route("https://accounts.google.com/gsi/client", route => route.fulfill({contentType:"application/javascript",body:`window.google={accounts:{id:{initialize(){},renderButton(host,options){const button=document.createElement("button");button.type="button";button.setAttribute("aria-label","Continue with Google");button.textContent=options.type==="icon"?"G":"Continue with Google";button.style.cssText=options.type==="icon"?"width:44px;height:44px;background:white;border:1px solid #ddd":"width:100%;height:32px;background:white;border:1px solid #ddd";host.append(button)}}}}`}));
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
      await page.locator(".bb-immersive-composition[data-ready=true]").waitFor({state:"attached"});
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
      await page.getByRole("heading",{name:/^Did you know\?/}).waitFor();
      await preview.getByRole("heading",{level:3}).waitFor();
      assert.ok((await preview.locator(".bb-bites-inline-fact").innerText()).length>60);
      assert.equal(await page.getByRole("button",{name:"Reveal the answer",exact:true}).count(),0);
      await page.locator(".bb-immersive-composition[data-ready=true]").waitFor({state:"attached"});
      await page.locator(".bb-immersive-composition").evaluate(img=>img.decode());
      assert.equal(await page.locator(".bb-immersive-composition").evaluate(img=>img.naturalWidth),941);
      assert.equal(await page.locator(".bb-immersive-garnish").count(),1);
      assert.equal(await page.locator(".bb-immersive-steam .bb-vapour-wisp").count(),6);
      assert.equal(await page.locator(".bb-immersive-steam .bb-vapour-wisp").first().evaluate(el=>getComputedStyle(el).animationName),"none");
      if(width===390){
        await page.emulateMedia({reducedMotion:"no-preference"});
        await checkVapour(page,".bb-immersive-steam");
        await page.emulateMedia({reducedMotion:"reduce"});
      }
      assert.equal(await page.locator(".bb-bites--login .bb-bites-nav button").count(),2);
      assert.equal(await page.locator(".bb-discovery-count").count(),1);
      assert.equal(await page.locator(".bb-immersive-garnish").first().evaluate(el=>getComputedStyle(el).animationName),"none");
      assert.equal(await page.getByRole("dialog").count(),0);
      assert.equal(await page.locator(".bb-immersive-pause, .bb-dyk-play").count(),0);
      await page.getByText("Motion settings",{exact:true}).click();
      const automatic=page.getByRole("checkbox",{name:"Automatic stories"});
      assert.equal(await automatic.isChecked(),false,"Reduced motion defaults to manual stories");
      await automatic.check();
      assert.equal(await automatic.isChecked(),true);
      await automatic.uncheck();
      await page.getByText("Motion settings",{exact:true}).click();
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
      const originalPrimaryY=await page.locator(".bb-access-customer").evaluate(el=>el.getBoundingClientRect().top+scrollY);
      for(let i=0;i<13;i++) {
        assert.ok((await preview.locator(".bb-bites-inline-fact").innerText()).length>60);
        const bounds=await page.evaluate(()=>{const photo=document.querySelector(".bb-bites-photo").getBoundingClientRect();const copy=document.querySelector(".bb-discovery-copy").getBoundingClientRect();const fact=document.querySelector(".bb-bites-inline-fact").getBoundingClientRect();const nav=document.querySelector(".bb-bites-nav").getBoundingClientRect();const cta=document.querySelector(".bb-access-customer").getBoundingClientRect();return {photoClear:photo.right<=copy.left+1&&photo.height>=100,readable:fact.bottom<=nav.top+1&&fact.left>=copy.left-1&&fact.right<=copy.right+1,aboveFold:cta.bottom+scrollY<=innerHeight+1,primaryY:cta.y+scrollY,overflow:document.documentElement.scrollWidth>innerWidth+1};});
        assert(bounds.photoClear&&bounds.readable&&bounds.aboveFold&&!bounds.overflow,JSON.stringify(bounds));
        assert(Math.abs(bounds.primaryY-originalPrimaryY)<=1,"Revealing a fact must not shift account actions");
        await page.getByRole("button",{name:"Next food story",exact:true}).click();
      }
      if(width===390){
        await page.clock.install();
        const before=await preview.getAttribute("data-story-id");
        await page.clock.fastForward(40000);
        assert.equal(await preview.getAttribute("data-story-id"),before,"No automatic story advancement");
      }
      for (const [role,title,icon] of [["Customer","Welcome back","utensils-crossed"],["Partner","Partner login","building-2"],["Vendor","Vendor login","truck"]]) {
        await page.goto((process.env.TEST_ORIGIN || "http://127.0.0.1:4173") + "/login");
        await page.getByRole("button",{name:role==="Customer"?/^Order Food/:new RegExp("^" + role + " Login")}).click();
        await page.getByRole("heading",{name:title,exact:true}).waitFor();
        if (role === "Customer") {
          const artwork = page.locator(".bb-premium-food img");
          await artwork.waitFor();
          await artwork.evaluate(img => img.decode());
          assert.equal(await artwork.evaluate(img => img.naturalWidth),320,"High-resolution artwork must decode");
          assert.equal(await page.locator(".bb-live-garnish").count(),4);
          const heroBounds = await page.evaluate(() => {
            const food=document.querySelector(".bb-live-food").getBoundingClientRect();
            const title=document.querySelector(".auth-login-heading h1").getBoundingClientRect();
            const hero=document.querySelector(".auth-login-heading").getBoundingClientRect();
            const copy=document.querySelector(".auth-login-heading h1 + p").getBoundingClientRect();
            const range=document.createRange(); range.selectNodeContents(document.querySelector(".auth-login-heading h1"));
            const lines=[...range.getClientRects()];
            return {food:food.left,title:title.right,copy:copy.right,textRight:Math.max(...lines.map(r=>r.right)),foodWidth:food.width,heroWidth:hero.width,heroHeight:hero.height};
          });
          assert(Math.max(heroBounds.title,heroBounds.copy,heroBounds.textRight)<=heroBounds.food+1,"Copy and food scene must not overlap");
          assert(heroBounds.heroHeight<=210,"Hero should stay compact");
          assert(heroBounds.foodWidth>=Math.min(heroBounds.heroWidth*.46,210)-1,"Food scene must occupy at least 46% of hero or reach its 210px cap");
          assert.equal(await page.locator(".bb-live-garnish").first().evaluate(el=>getComputedStyle(el).animationName),"none","Reduced motion must stop garnish");
          assert.equal(await page.locator(".bb-role-symbol").count(),0);
          if(width===412) {
            await page.emulateMedia({reducedMotion:"no-preference"});
            const garnish=page.locator(".bb-live-mint");
            await page.waitForTimeout(1000);
            const before=await garnish.evaluate(el=>getComputedStyle(el).transform);
            await page.waitForTimeout(450);
            const after=await garnish.evaluate(el=>getComputedStyle(el).transform);
            assert.notEqual(before,after,"Garnish must continue moving after entrance");
            assert.equal(await garnish.evaluate(el=>getComputedStyle(el).animationIterationCount),"infinite");
            const motion=await page.locator(".bb-live-garnish").evaluateAll(async items=>Promise.all(items.map(async el=>{
              const animation=el.getAnimations()[0];
              const {duration,delay,iterations}=animation.effect.getTiming();
              animation.pause();
              await animation.ready;
              const points=[];
              // Sample exact keyframe phases in a full active iteration, accounting for negative CSS delays.
              for (const phase of [0,.0625,.125,.1875,.25,.3125,.375,.4375,.5,.5625,.625,.6875,.75,.8125,.875,.9375,1]) {
                animation.currentTime=duration*(1+phase)+delay;
                const matrix=new DOMMatrix(getComputedStyle(el).transform);
                points.push({x:matrix.e,y:matrix.f});
              }
              animation.play();
              return {xRange:Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),yRange:Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y)),infinite:iterations===Infinity,loopGap:Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y),name:getComputedStyle(el).animationName};
            })));
            for(const item of motion) assert(item.infinite&&item.xRange>=14&&item.yRange>=14&&item.loopGap<.1,"Every garnish needs visible seamless travel: "+JSON.stringify(item));
            assert.equal(new Set(motion.map(item=>item.name)).size,4,"Ingredients must use distinct trajectories");
            assert.equal(await page.locator(".bb-live-bowl-window").evaluate(el=>getComputedStyle(el).animationName),"none","The bowl should stay grounded while ingredients move");
            await checkVapour(page,".bb-live-steam");
            assert.equal(await page.locator(".bb-live-pause").count(),0);
            await page.getByText("Motion settings",{exact:true}).click();
            await page.getByRole("checkbox",{name:"Food animations"}).uncheck();
            assert.equal(await garnish.evaluate(el=>getComputedStyle(el).animationPlayState),"paused");
            await page.getByRole("checkbox",{name:"Food animations"}).check();
            assert.equal(await garnish.evaluate(el=>getComputedStyle(el).animationPlayState),"running");
            await page.emulateMedia({reducedMotion:"reduce"});
          }
        } else {
          await page.locator(".bb-role-symbol svg.lucide-" + icon).waitFor();
          assert.equal(await page.locator(".bb-premium-food").count(),0);
        }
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
          const g=await page.getByRole("button",{name:"Continue with Google",exact:true}).boundingBox();
          const a=await page.getByRole("button",{name:"Continue with Apple",exact:true}).boundingBox();
          assert(g && a && g.width>=40 && a.width>=44 && Math.abs(g.y-a.y)<=4 && g.x+g.width<=a.x+1,"Provider icons must be accessible and side by side");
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
        if (role === "Customer") assert(layout.headerBg.includes("linear-gradient"),"Premium customer hero must have gradient");
        else assert.equal(layout.headerBg,"none");
        assert.equal(layout.cardBorder,"0px");
        assert.equal(layout.mainCardBorder,"0px");
        for (const f of layout.fields) {assert(f.height>=48);assert.equal(f.border,"1px");assert.equal(f.inner,"rgba(0, 0, 0, 0)");}
        await page.getByRole("heading",{name:title,exact:true}).focus();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({path:out+"/"+width+"x"+height+"-"+role.toLowerCase()+".png",fullPage:true,animations:"disabled",caret:"hide"});
        await page.getByRole("button",{name:"Change account type",exact:true}).click();
        await page.getByRole("button",{name:/^Order Food/}).waitFor();
      }
      console.log("Verified customer, partner and vendor at "+width+"x"+height);
    } finally {await context.close();}
  }
} finally {await browser.close();}
