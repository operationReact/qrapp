import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin=process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out=process.env.SCREENSHOT_DIR;
assert(out);
await mkdir(out,{recursive:true});
const location={id:1,name:"Meenakshi Towers",active:true,selectedByUser:true};
const categories=[{id:1,name:"Biscuits"},{id:2,name:"Packaged Drinks"},{id:3,name:"Breakfast Specials"},{id:4,name:"Lunch Meals"}];
const names=[["Oreo Vanilla Creme 120g"],["Coca-Cola Can 300ml","Lemon Soda"],["Healthy Oat Meal","Oats Banana Smoothie","Peanut Butter Toast","Puri"],["Combo Meal","Chapathi Combo","Mini Thali","Full Meals"]];
const menu=categories.flatMap((category,i)=>names[i].map((name,j)=>({id:i*10+j+1,name,category,price:40+j*10,available:true,isVeg:true,locationId:1})));
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,390,412]) {
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,hasTouch:true,reducedMotion:"reduce",locale:"en-IN",serviceWorkers:"block"});
  try {
   await context.addInitScript(loc=>localStorage.setItem("active-location",JSON.stringify(loc)),location);
   await context.route("https://api.broandbro.in/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, OPTIONS"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    const data=path==="/api/locations/public"?[location]:path==="/api/locations/public/search"?{content:[location],totalElements:1,page:0,hasNext:false}:path==="/menu"?menu:path==="/categories"?categories:path==="/api/home/campaigns"?{hero:[{id:1,type:"HERO",title:"Build Your Own Combo",subtitle:"Mix and match your favorites.",badge:"Everyday favorites",ctaLabel:"Start Building",targetType:"COMBO",targetId:"byoc",imageUrl:origin+"/bro-logo.png"}],discovery:[],promotions:[]}:path==="/api/hall-of-happiness/config"?{enabled:true}:path==="/api/hall-of-happiness"?{content:[{id:1,sourceType:"ADMIN_CURATED",caption:"Caption",eventLabel:"Client Nane",imageUrl:origin+"/bro-logo.png"}]}:[];
    return route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   await page.goto(origin+"/");
   const home=page.locator(".customer-home-compact");
   await home.waitFor();
   const single=home.locator("section[id='Biscuits'] .customer-menu-card-horizontal");
   await single.waitFor();
   assert.equal(await single.evaluate(el=>getComputedStyle(el).display),"grid");
   const pair=home.locator("section[id='Packaged%20Drinks'] .customer-home-pair");
   await pair.waitFor();
   assert.equal(await pair.locator("article").count(),2);
   const hero=home.locator(".customer-home-hero:visible");
   const cta=hero.getByRole("button",{name:"Start Building"});
   await cta.waitFor();
   const header=hero.locator("input[placeholder='Biryani..']:visible");
   const geometry=await Promise.all([hero.boundingBox(),cta.boundingBox(),header.boundingBox()]);
   assert(geometry.every(Boolean),"Hero controls must be visible");
   assert(geometry[0].height<=360 && geometry[1].y>=geometry[2].y+geometry[2].height && geometry[1].y+geometry[1].height<=geometry[0].y+geometry[0].height,"Hero action must not overlap search or overflow");
   const hall=home.getByTestId("hall-of-happiness-section");
   await hall.getByText("A Bro & Bro celebration",{exact:true}).waitFor();
   assert.equal(await hall.getByText("Client Nane",{exact:true}).count(),0);
   assert(await hall.evaluate(el=>Boolean(document.querySelector(".customer-home-compact main").compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"No horizontal page overflow");
   await single.getByRole("button",{name:"Add to cart",exact:true}).click();
   const cart=page.getByTestId("sticky-cart-bar");
   await page.evaluate(()=>window.scrollTo(0,0));
   await cart.getByRole("button",{name:"View cart"}).waitFor();
   await page.screenshot({path:out+"/"+width+"-home.png",animations:"disabled"});
   await page.evaluate(()=>window.scrollTo(0,Math.min(600,document.documentElement.scrollHeight-innerHeight)));
   await page.waitForFunction(()=>document.querySelector('[data-testid="sticky-cart-bar"]')?.getAttribute("aria-hidden")==="true");
   await page.waitForFunction(()=>document.querySelector('[data-testid="sticky-cart-bar"]').getBoundingClientRect().top>=innerHeight-1);
   await page.screenshot({path:out+"/"+width+"-scroll.png",animations:"disabled"});
   console.log("Verified compact customer home, cart and hero at "+width+"px");
  } finally {await context.close();}
 }
} finally {await browser.close();}
