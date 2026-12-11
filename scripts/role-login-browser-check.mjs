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
  for(const phase of [.0001,.12,.28,.48,.70,.88,.9999]){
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
  for (const [width,height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[1024,768],[1440,900]]) {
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
      await page.waitForURL((process.env.TEST_ORIGIN || "http://127.0.0.1:4173") + "/login");
      await page.locator(".bb-access-premium").waitFor();
      await page.locator(".bb-bites-preview img").evaluate(img => img.decode());
      await page.locator(".bb-entry-composition").evaluate(img=>img.decode());
      await page.evaluate(() => document.fonts.ready);
      const chooser = await page.evaluate(() => {
        const get = s => document.querySelector(s);
        const rect = s => get(s).getBoundingClientRect();
        const style = s => getComputedStyle(get(s));
        const customer=rect(".bb-access-customer");
        const businessRows=[...document.querySelectorAll(".bb-access-business-row")];
        const [operator,vendor,partner]=businessRows.map(el=>el.getBoundingClientRect());
        const within = r=>r.left>=-1&&r.right<=innerWidth+1;
        const img=get(".bb-bites-preview img");
        return {overflow:document.documentElement.scrollWidth>innerWidth+1,visible:[customer,operator,vendor,partner].every(within),image:img.naturalWidth>0,customerBg:style(".bb-access-customer").backgroundColor,customerGradient:style(".bb-access-customer").backgroundImage,sideBySide:Math.abs(operator.top-vendor.top)<2&&operator.right<=vendor.left&&Math.abs(operator.width-vendor.width)<=1&&Math.abs(operator.bottom-vendor.bottom)<=1,partnerFullWidth:Math.abs(partner.left-operator.left)<=1&&Math.abs(partner.right-vendor.right)<=1&&partner.top>=Math.max(operator.bottom,vendor.bottom),portalOrder:businessRows.map(el=>el.dataset.portal).join(",")==="operator,vendor,partner",customerPriority:customer.width>operator.width&&customer.bottom<=operator.top,targets:[customer,operator,vendor,partner].every(r=>r.height>=44)};
      });
      assert(!chooser.overflow&&chooser.visible&&chooser.image&&chooser.sideBySide&&chooser.partnerFullWidth&&chooser.portalOrder&&chooser.customerPriority&&chooser.targets,JSON.stringify(chooser));
      assert(chooser.customerBg==="rgb(229, 29, 49)"||chooser.customerGradient.includes("rgb(229, 29, 49)"),"Customer CTA must retain brand red");
      const partnerAccent=await page.locator('.bb-access-business-row[data-portal="partner"]').evaluate(card=>{
        const arrow=card.querySelector(".bb-access-business-arrow"),copy=card.querySelector(".bb-access-business-copy");
        const r=card.getBoundingClientRect(),a=arrow.getBoundingClientRect(),c=copy.getBoundingClientRect();
        return {accent:getComputedStyle(card).backgroundImage.includes("linear-gradient"),visible:getComputedStyle(arrow).display!=="none"&&a.width>=15,
          balanced:a.left>=c.right-1&&r.right-a.right>=8&&r.right-a.right<=42,centered:Math.abs((a.top+a.bottom)/2-(r.top+r.bottom)/2)<=2,copyCentered:[...copy.children].every(el=>{const t=el.getBoundingClientRect();return Math.abs((t.left+t.right)/2-(r.left+r.right)/2)<=2;}),rightArrow:arrow.classList.contains("lucide-arrow-right")};
      });
      assert(Object.values(partnerAccent).every(Boolean),"Partner card visual balance: "+JSON.stringify(partnerAccent));
      const heroPolish=await page.evaluate(()=>{
        const get=s=>document.querySelector(s),rect=s=>get(s).getBoundingClientRect();
        const stage=rect(".bb-entry-stage"),food=rect(".bb-entry-composition"),copy=rect(".bb-entry-hero-copy");
        const [a,b]=[...document.querySelectorAll(".bb-access-business-copy strong")].map(el=>el.getBoundingClientRect());
        const [p,v]=[...document.querySelectorAll(".bb-access-business-copy small")].map(el=>el.getBoundingClientRect());
        const img=get(".bb-entry-composition"),canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
        const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        return {foodContained:food.left>=stage.left-1&&food.right<=stage.right+1&&food.top>=copy.bottom-1&&food.bottom<=stage.bottom+1,
          aligned:Math.abs(a.top-b.top)<=1&&Math.abs(p.top-v.top)<=1,
          steamBehind:Number(getComputedStyle(get(".bb-entry-vapour")).zIndex)<Number(getComputedStyle(img).zIndex),
          transparent:data.some((n,i)=>i%4===3&&n===0),
          optionsClosed:!get(".bb-entry-story-options").open};
      });
      assert(Object.values(heroPolish).every(Boolean),"Entry visual geometry: "+JSON.stringify(heroPolish));
      await page.screenshot({path:out+"/"+width+"x"+height+"-account-selection.png",fullPage:true,animations:"disabled",caret:"hide"});

      const preview=page.locator(".bb-bites-preview");
      const initial=await preview.getAttribute("data-story-id");
      await page.getByRole("heading",{name:"Choose account type",exact:true}).waitFor({state:"attached"});
      await page.getByRole("heading",{name:/^Did you know\?/}).waitFor();
      await preview.getByRole("heading",{level:3}).waitFor();
      assert.ok((await preview.locator(".bb-bites-inline-fact").innerText()).length>60);
      assert.equal(await page.getByRole("button",{name:"Reveal the answer",exact:true}).count(),0);
      await page.locator(".bb-entry-composition").evaluate(img=>img.decode());
      await page.locator(".bb-entry-composition").evaluate(img=>img.decode());
      assert.deepEqual(await page.locator(".bb-entry-composition").evaluate(img=>[img.naturalWidth,img.naturalHeight]),[660,502]);
      assert.equal(await page.locator(".bb-entry-biryani,.bb-entry-combo").count(),0,"No overlapping dishes");
      const orbit=page.locator(".bb-entry-depth-carousel");
      assert.equal(await orbit.locator(".bb-entry-depth-card").count(),3);
      const artwork=await orbit.locator("img").evaluateAll(async items=>Promise.all(items.map(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})));
      assert.deepEqual(artwork,[[660,502],[512,334],[512,274]]);
      assert.equal(await orbit.evaluate(el=>el.getAnimations({subtree:true}).length),0,"Reduced motion remains static");
      const resting=await orbit.locator(".bb-entry-depth-card").evaluateAll(cards=>cards.map(el=>el.getBoundingClientRect().width));
      assert(resting[0]>=Math.max(...resting.slice(1))*1.6,"Static layout also has a clear hero dish");
      assert.equal(await page.locator(".bb-immersive-garnish").count(),0);
      assert.equal(await page.locator(".bb-immersive-steam .bb-vapour-wisp").count(),6);
      assert.equal(await page.locator(".bb-immersive-steam .bb-vapour-wisp").first().evaluate(el=>getComputedStyle(el).animationName),"none");
      if(width===390){
        await page.emulateMedia({reducedMotion:"no-preference"});
        await checkVapour(page,".bb-immersive-steam");
        const depth=await page.locator(".bb-entry-depth-card").evaluateAll(async cards=>{
          const animations=cards.map(el=>el.getAnimations().find(a=>a.animationName==="bb-entry-depth-cycle"));
          if(animations.some(a=>!a))throw Error("Missing independent depth animations");
          await Promise.all(animations.map(async a=>{a.pause();await a.ready;}));
          const samples=[];
          for(const time of [0,4000,8000]){
            animations.forEach(a=>a.currentTime=12000+time);
            samples.push(cards.map(el=>{const r=el.getBoundingClientRect(),style=getComputedStyle(el);return {dish:el.dataset.dish,width:r.width,center:r.left+r.width/2,z:Number(style.zIndex),opacity:Number(style.opacity)};}));
          }
          animations.forEach(a=>a.play());
          return samples;
        });
        const winners=new Set();
        for(const phase of depth){
          const ordered=phase.slice().sort((a,b)=>b.width-a.width);
          assert(ordered[0].width>=ordered[1].width*1.6&&ordered[0].z>ordered[1].z&&ordered[0].opacity>.95,"Foreground food must dominate: "+JSON.stringify(phase));
          assert(ordered[0].center>Math.min(...phase.map(x=>x.center))&&ordered[0].center<Math.max(...phase.map(x=>x.center)),"Side plates remain on either side");
          winners.add(ordered[0].dish);
        }
        assert.equal(winners.size,3,"Every plate must take a full foreground turn");
        // Test the whole loop, not just the three ideal foreground snapshots.
        const cycle=await page.locator(".bb-entry-depth-card").evaluateAll(async cards=>{
          const animations=cards.map(el=>el.getAnimations().find(a=>a.animationName==="bb-entry-depth-cycle"));
          await Promise.all(animations.map(async a=>{a.pause();await a.ready;}));
          const samples=[];
          for(let time=0;time<=12000;time+=100){
            animations.forEach(a=>a.currentTime=12000+time);
            samples.push(cards.map(el=>{
              const r=el.getBoundingClientRect(),style=getComputedStyle(el);
              return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,o:Number(style.opacity),z:Number(style.zIndex)};
            }));
          }
          animations.forEach(a=>a.play());
          return samples;
        });
        for(let dish=0;dish<3;dish++){
          const first=cycle[0][dish],last=cycle.at(-1)[dish];
          for(const key of ["x","y","w","o","z"])assert(Math.abs(first[key]-last[key])<.1,"Carousel seam must match for "+key);
          const steps=cycle.slice(1).map((frame,i)=>Math.hypot(frame[dish].x-cycle[i][dish].x,frame[dish].y-cycle[i][dish].y));
          const widths=cycle.slice(1).map((frame,i)=>Math.abs(frame[dish].w-cycle[i][dish].w));
          assert(Math.min(...steps)>.05,"No stationary interval or reset in the closed orbit");
          assert(Math.max(...steps)<12&&Math.max(...widths)<12,"No abrupt position or scale jump");
          assert(Math.abs(steps[0]-steps.at(-1))<2,"Velocity must remain continuous across the third-to-first handoff");
          assert(cycle.every(frame=>frame[dish].o>=.879),"Rear dishes should not fade into ghosts");
        }

        await page.emulateMedia({reducedMotion:"reduce"});
      }
      assert.equal(await page.locator(".bb-bites--login .bb-bites-nav button").count(),2);
      assert.equal(await page.locator(".bb-discovery-count").count(),1);
      assert.equal(await page.locator(".bb-dyk-dots").count(),0,"No crowded dot row");
      assert.equal(await page.locator(".bb-entry-platter").evaluate(el=>getComputedStyle(el).animationName),"none");
      assert.equal(await page.getByRole("dialog").count(),0);
      assert.equal(await page.locator(".bb-immersive-pause, .bb-dyk-play").count(),0);
      await page.getByText("Story options",{exact:true}).click();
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
      await page.getByText("Story options",{exact:true}).click();
      const primary=await page.locator(".bb-access-customer").boundingBox();
      const scene=await preview.boundingBox();
      assert(primary.y+primary.height<=height,"Customer login should be above the fold");
      if(width>=1024){
        const desktop=await page.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const stage=rect(".bb-entry-stage"), customer=rect(".bb-access-customer"), business=rect(".bb-access-business"), story=rect(".bb-bites--login"), actions=rect(".bb-access-actions");
          return {sideBySide:stage.right<=customer.left+1&&customer.top>=stage.top-1&&business.bottom<=stage.bottom+1,
            sameColumn:Math.abs(customer.left-business.left)<2&&Math.abs(customer.right-business.right)<2,
            secondary:story.top>=Math.max(stage.bottom,business.bottom)-1&&Math.abs(story.left-actions.left)<2&&Math.abs(story.right-actions.right)<2,
            fold:business.bottom<=innerHeight&&story.top<innerHeight, compact:actions.height<=430};
        });
        assert(Object.values(desktop).every(Boolean),"Desktop chooser prioritizes login alongside artwork and keeps discovery below: "+JSON.stringify(desktop));
      }else if(width<900)assert(primary.y+primary.height<=scene.y,"Customer access precedes optional discovery");
      else assert(primary.x+primary.width<=scene.x,"Business access sits left of discovery");
      const originalPrimaryY=await page.locator(".bb-access-customer").evaluate(el=>el.getBoundingClientRect().top+scrollY);
      for(let i=0;i<13;i++) {
        assert.ok((await preview.locator(".bb-bites-inline-fact").innerText()).length>60);
        const bounds=await page.evaluate(()=>{const photo=document.querySelector(".bb-bites-photo").getBoundingClientRect();const copy=document.querySelector(".bb-discovery-copy").getBoundingClientRect();const fact=document.querySelector(".bb-bites-inline-fact").getBoundingClientRect();const nav=document.querySelector(".bb-bites-nav").getBoundingClientRect();const cta=document.querySelector(".bb-access-customer").getBoundingClientRect();return {photoClear:photo.right<=copy.left+1&&photo.height>=68&&photo.width<=106,readable:fact.bottom<=nav.top+1&&fact.left>=copy.left-1&&fact.right<=copy.right+1&&document.querySelector(".bb-bites-inline-fact").scrollHeight<=fact.height+2,aboveFold:cta.bottom+scrollY<=innerHeight+1,primaryY:cta.y+scrollY,overflow:document.documentElement.scrollWidth>innerWidth+1};});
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
      for (const [role,title,icon] of [["Customer","Welcome back","utensils-crossed"],["Partner","Partner login","building-2"],["Supplier","Supplier login","truck"],["Operator","Operator login","store"]]) {
        await page.goto((process.env.TEST_ORIGIN || "http://127.0.0.1:4173") + "/login");
        await page.getByRole("button",{name:role==="Customer"?/^Customer Login/:new RegExp("^" + role + " Login")}).click();
        await page.getByRole("heading",{name:title,exact:true}).waitFor();
        if (role === "Customer") {
          const scene=page.locator(".bb-signin-food-scene");
          const art=scene.locator(".bb-signin-food-art");
          assert.equal(await art.count(),3,"Three full-resolution compositions");
          const assets=await art.evaluateAll(async items=>Promise.all(items.map(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})));
          assert.deepEqual(assets,[[660,502],[512,334],[512,274]]);
          assert.equal(await page.locator(".bb-food-orbit,.bb-orbit-dish,.bb-live-garnish,.bb-live-steam").count(),0,"No orbit or artificial steam");
          const heroBounds=await page.evaluate(()=>{
            const food=document.querySelector(".bb-signin-food-scene").getBoundingClientRect();
            const img=document.querySelector(".bb-signin-food-art").getBoundingClientRect();
            const title=document.querySelector(".auth-login-heading h1").getBoundingClientRect();
            const hero=document.querySelector(".auth-login-heading").getBoundingClientRect();
            const copy=document.querySelector(".auth-login-heading h1 + p").getBoundingClientRect();
            const range=document.createRange();range.selectNodeContents(document.querySelector(".auth-login-heading h1"));
            return {food:food.left,title:title.right,copy:copy.right,textRight:Math.max(...[...range.getClientRects()].map(r=>r.right)),foodWidth:food.width,heroWidth:hero.width,heroHeight:hero.height,imageFits:img.left>=food.left-1&&img.right<=food.right+1&&img.top>=food.top-1&&img.bottom<=food.bottom+1};
          });
          assert(Math.max(heroBounds.title,heroBounds.copy,heroBounds.textRight)<=heroBounds.food+1,"Copy and artwork do not overlap");
          assert(heroBounds.heroHeight<=210&&heroBounds.imageFits,"Compact hero and contained artwork");
          assert(heroBounds.foodWidth>=Math.min(heroBounds.heroWidth*.46,210)-1,"Food retains visual prominence");
          assert.deepEqual(await art.evaluateAll(items=>items.map(el=>Number(getComputedStyle(el).opacity))),[1,0,0],"Reduced motion keeps one still photo");
          assert.equal(await scene.locator("svg").count(),0);
          assert.equal(await page.locator(".bb-role-symbol").count(),0);
          if(width===412){
            await page.emulateMedia({reducedMotion:"no-preference"});
            await page.waitForFunction(()=>document.querySelector('.bb-signin-food-scene[data-active="true"] .bb-signin-lottie[data-engine="lottie"] svg'));
            const samples=await art.evaluateAll(async items=>{
              const animations=items.map(el=>el.getAnimations().find(a=>a.animationName==="bb-signin-dissolve"));
              animations.forEach(a=>a.pause());await Promise.all(animations.map(a=>a.ready));
              const poses=[];
              for(const time of [400,3600,6800,10000]){
                animations.forEach(a=>a.currentTime=time);
                poses.push(items.map(el=>Number(getComputedStyle(el).opacity)));
              }
              const iterations=animations.every(a=>a.effect.getTiming().iterations===Infinity);
              animations.forEach(a=>a.play());return {poses,iterations};
            });
            assert(samples.iterations);
            assert.deepEqual(samples.poses.map(p=>p.indexOf(Math.max(...p))),[0,1,2,0],"Three photos alternate every 3.2 seconds");
            await page.getByPlaceholder("10-digit mobile number").focus();
            await page.getByPlaceholder("10-digit mobile number").fill("9999999999");
            assert.equal(await art.first().evaluate(el=>getComputedStyle(el).animationPlayState),"running","Motion continues during entry");
            const frame=await scene.locator(".bb-signin-lottie").getAttribute("data-frame");
            await page.waitForFunction(before=>{const host=document.querySelector(".bb-signin-lottie");return host?.dataset.frame&&host.dataset.frame!==before;},frame);
            await page.getByPlaceholder("10-digit mobile number").fill("");
            await page.emulateMedia({reducedMotion:"reduce"});
            await page.waitForFunction(()=>!document.querySelector(".bb-signin-lottie svg"));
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
        await page.getByRole("button",{name:/^Customer Login/}).waitFor();
      }
      console.log("Verified customer, partner and vendor at "+width+"x"+height);
    } finally {await context.close();}
  }
} finally {await browser.close();}
