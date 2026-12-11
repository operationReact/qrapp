import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const out=process.env.SCREENSHOT_DIR;
assert(out);
await mkdir(out,{recursive:true});
const locations=[
{id:1,name:"Meenakshi Towers",latitude:17.44,longitude:78.37,active:true},
{id:2,name:"Mindspace",locationPhotoUrl:"fixture-photo",latitude:17.45,longitude:78.38,active:true},
{id:3,name:"Pragati Nagar",latitude:17.51,longitude:78.40,active:true}
];
const browser=await chromium.launch({headless:true});
try {
 for(const [width,height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[1440,900]]) {
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block",colorScheme:"light",geolocation:{latitude:17.44,longitude:78.37},permissions:["geolocation"]});
  try {
   await context.route(/https:\/\/(?:thumb|upload)\.wikimedia\.org\//, route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#e4e4e7"/></svg>'}));
   await context.route("https://api.broandbro.in/**",async route=>{
    const url=new URL(route.request().url());
    const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
    if(route.request().method()==="OPTIONS") return route.fulfill({status:204,headers});
    if(url.pathname==="/api/public/location-images/2") return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#eeeeee"/></svg>',headers});
    const rows=locations.filter(l=>l.name.toLowerCase().includes((url.searchParams.get("search")||"").toLowerCase()));
    const data=url.pathname==="/api/locations/public/search"?{content:rows,totalElements:rows.length,page:0,hasNext:false}:url.pathname==="/api/locations/public"?locations:url.pathname==="/menu"?[{id:701,name:"Test Veg Sandwich",description:"Fresh sandwich",price:65,isVeg:true,available:true,category:{id:8,name:"Snacks"}}]:url.pathname==="/categories"?[{id:8,name:"Snacks"}]:[];
    await route.fulfill({json:data,headers});
   });
   await context.addInitScript(()=>localStorage.setItem("recent-locations",JSON.stringify([{id:"2",at:Date.now()}])));
   const page=await context.newPage();
   const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4173";
   await page.goto(origin+"/");
   await page.getByTestId("guest-catalogue-notice").waitFor();
   await page.getByRole("heading",{name:"Test Veg Sandwich",exact:true}).first().waitFor();
   assert.equal(await page.getByRole("dialog").count(),0,"Guest entry must not open a location chooser");
   assert.equal(await page.evaluate(()=>localStorage.getItem("active-location")),null,"Preview must not persist an ordering location");
   assert.equal(new URL(page.url()).pathname,"/");
   await page.getByRole("button",{name:"Add to cart",exact:true}).first().click();
   const chooser=page.getByRole("dialog");
   await chooser.getByRole("heading",{name:"Choose your food court"}).waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem("active-location")),null);
   await chooser.getByRole("button",{name:"Keep browsing"}).click();
   await chooser.waitFor({state:"hidden"});
   await page.goto(origin+"/login");
   await page.waitForURL(origin+"/login");
   for(const role of ["Customer","Partner","Supplier","Operator"]) await page.getByRole("button",{name:new RegExp("^"+role+" Login")}).waitFor();
   assert.equal(await page.locator(".loc-landing-editorial").count(),0,"Root must bypass the archived location landing");
   await page.goto(origin+"/?view=locations");
   const cards=page.locator(".loc-card");
   await cards.last().waitFor();
   assert.equal(await cards.count(),3);
   assert.equal(await page.locator(".loc-card--featured, .loc-card--recommended").count(),0);
   assert.equal(await page.locator(".loc-experience, .loc-features").count(),0);
   assert.equal(await page.locator(".loc-promise").count(),0);
   assert.equal(await page.locator(".bb-bites").count(),0,"Food discovery belongs exclusively on login");
   const closing=await page.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect();
    const within=el=>{const r=rect(el);return r.left>=-1&&r.right<=innerWidth+1;};
    const invitation=document.querySelector(".loc-account-invitation");
    const actions=[...document.querySelectorAll(".loc-account-actions a")];
    const cards=[...document.querySelectorAll(".loc-card")];
    const footer=[...document.querySelectorAll(".loc-landing-footer-mobile footer,.loc-landing-footer-desktop footer")].find(el=>rect(el).width>0);
    return {invitation:!!invitation&&within(invitation),actions:actions.length===2&&actions.every(el=>within(el)&&rect(el).height>=44),footerBg:getComputedStyle(footer).backgroundColor,whiteCards:cards.every(el=>getComputedStyle(el).backgroundColor==="rgb(255, 255, 255)")};
   });
   assert(closing.invitation&&closing.actions&&closing.whiteCards,JSON.stringify(closing));
   assert.equal(closing.footerBg,"rgb(255, 255, 255)");
   await page.locator(".loc-account-invitation").getByText("Your next favourite meal awaits.",{exact:true}).waitFor();
   assert.equal(await page.locator(".loc-account-invitation").getByRole("link",{name:"Create an account"}).getAttribute("href"),"/register");
   assert.equal(await page.locator(".loc-account-invitation").getByRole("link",{name:"Sign in"}).getAttribute("href"),"/login");
   const photo=page.getByRole("button",{name:"Explore Mindspace"}).locator(".loc-media img");
   await photo.waitFor();
   await photo.evaluate(img=>img.decode());
   assert(await photo.evaluate(img=>img.naturalWidth>0));
   await page.locator(".loc-landing-masthead").waitFor();
   await page.getByRole("heading",{name:/Every location.*One standard/}).waitFor();
   assert.equal(await page.locator(".loc-hero-ring, .loc-motes").count(),0);
   const masthead=await page.evaluate(()=>{
     const header=document.querySelector(".loc-header");
     const button=document.querySelector(".loc-header .loc-signin");
     const r=button.getBoundingClientRect();
     return {bg:getComputedStyle(header).backgroundColor,buttonHeight:r.height,buttonVisible:r.left>=0&&r.right<=innerWidth+1,heroBg:getComputedStyle(document.querySelector(".loc-hero")).backgroundColor};
   });
   assert.equal(masthead.bg,"rgb(255, 255, 255)");
   assert.equal(masthead.heroBg,"rgb(255, 255, 255)");
   assert(masthead.buttonHeight>=44&&masthead.buttonVisible,JSON.stringify(masthead));
   await page.locator(".loc-art-img").evaluate(img=>img.decode());
   assert(await page.locator(".loc-art-img").evaluate(img=>img.naturalWidth>0&&img.currentSrc.includes("bro-bro-corporate-food-court")));
   const layout=await page.evaluate(()=>{
    const within=el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;};
    const cards=[...document.querySelectorAll(".loc-card")];
    return {overflow:document.documentElement.scrollWidth>innerWidth+1,cards:cards.every(within),filters:[...document.querySelectorAll(".loc-filter")].every(within),stacked:cards.every((c,i)=>!i||c.getBoundingClientRect().top>cards[i-1].getBoundingClientRect().top),cardHeight:Math.max(...cards.map(c=>c.getBoundingClientRect().height))};
   });
   assert(!layout.overflow&&layout.cards&&layout.filters,JSON.stringify(layout));
   if(width<768) assert(layout.stacked&&layout.cardHeight<120,JSON.stringify(layout));
   await page.screenshot({path:out+"/"+width+"x"+height+"-home.png",fullPage:true,animations:"disabled"});
   assert.equal(await page.getByRole("button",{name:"Next food story",exact:true}).count(),0);
   assert.equal(await page.getByRole("dialog").count(),0);
   const search=page.getByRole("searchbox",{name:"Search locations"});
   await search.fill("Mindspace");
   await page.getByRole("button",{name:"Explore Meenakshi Towers"}).waitFor({state:"hidden"});
   await page.getByRole("button",{name:"Explore Mindspace"}).waitFor();
   assert.equal(await cards.count(),1);
   assert.equal(await page.locator(".loc-card--featured, .loc-card--recommended").count(),0);
   await page.getByRole("button",{name:"Clear search"}).click();
   await page.getByRole("button",{name:"Explore Meenakshi Towers"}).waitFor();
   await page.getByRole("button",{name:"Recently visited"}).click();
   await page.getByRole("button",{name:"Explore Mindspace"}).waitFor();
   assert.equal(await cards.count(),1);
   assert.match(await page.locator(".loc-card--recommended").innerText(),/Last visited/);
   await page.getByRole("button",{name:"Nearby",exact:true}).click();
   await page.locator(".loc-distance").last().waitFor();
   assert.equal(await cards.count(),3);
   assert.equal(await page.locator(".loc-card--recommended").count(),1);
   assert.match(await page.locator(".loc-card--recommended").innerText(),/Meenakshi Towers[\s\S]*Nearest/);
   await page.getByRole("button",{name:"All locations",exact:true}).click();
   await page.getByRole("button",{name:"Explore Meenakshi Towers"}).waitFor();
   if(width<768){
    const footer=page.locator(".loc-landing-footer-mobile footer");
    await footer.getByText("FSSAI Registered",{exact:true}).waitFor();
    const contacts=await footer.locator('section[aria-label="Contact information"] a').evaluateAll(links=>links.map(el=>{const r=el.getBoundingClientRect();return {top:r.top,height:r.height,left:r.left,right:r.right,href:el.getAttribute("href")};}));
    assert.equal(contacts.length,3);
    assert(contacts.every(r=>r.height>=44&&r.left>=0&&r.right<=width+1),JSON.stringify(contacts));
    assert(Math.abs(contacts[0].top-contacts[2].top)<2&&contacts[1].top>contacts[0].top,"Contact links must occupy two rows");
    assert(contacts.some(r=>r.href.startsWith("mailto:"))&&contacts.some(r=>r.href.startsWith("tel:")));

    await footer.getByRole("button",{name:"Legal & Safety"}).click();
    await footer.getByRole("link",{name:"FSSAI Information",exact:true}).waitFor();
   }
   await page.locator(".loc-section").screenshot({path:out+"/"+width+"x"+height+"-lower.png",animations:"disabled"});
   await page.getByRole("button",{name:"Explore Meenakshi Towers"}).click();
   await page.locator(".loc-landing-editorial").waitFor({state:"hidden"});
   await page.waitForFunction(()=>String(JSON.parse(localStorage.getItem("active-location")||"null")?.id)==="1");
   console.log("Verified landing at "+width+"x"+height);
  } finally {await context.close();}
 }
} finally {await browser.close();}
