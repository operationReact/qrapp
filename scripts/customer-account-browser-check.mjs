import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out = process.env.SCREENSHOT_DIR || "account-evidence";
await mkdir(out,{recursive:true});
const location={id:1,name:"Meenakshi Towers",active:true,selectedByUser:true};
const company={id:2,name:"NIYE",active:true};
const profile={id:1,role:"CUSTOMER",name:"Sample Customer",phone:"+910000004670",defaultLocation:location,customerCompany:company};
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,360,390,412,768,1440]) {
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block",locale:"en-IN"});
  try {
   await context.addInitScript(({profile,location})=>{
    if(!sessionStorage.getItem("account-fixture")) {
      localStorage.setItem("user",JSON.stringify({...profile,info:profile,token:"browser-test-fixture"}));
      localStorage.setItem("active-location",JSON.stringify(location));
      sessionStorage.setItem("account-fixture","1");
    }
   },{profile,location});
   await context.route("https://api.broandbro.in/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, PUT, POST, DELETE, OPTIONS"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(route.request().method()!=="GET")return route.fulfill({status:405,headers,body:"Fixture is read only"});
    const data=path==="/auth/me"?profile:path.includes("/customer-companies")?[company]:path.includes("/locations/public/search")?{content:[location],totalElements:1,page:0,hasNext:false}:path.includes("/locations")?[location]:path.includes("/wallet")?{balance:0}:[];
    return route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   await page.goto(origin+"/profile");
   const main=page.getByTestId("customer-account");
   await main.waitFor();
   await page.getByText(profile.name,{exact:true}).first().waitFor();
   const rewards=page.getByTestId("account-rewards");
   const style=await rewards.evaluate(el=>({background:getComputedStyle(el).backgroundColor,gradient:getComputedStyle(el).backgroundImage,color:getComputedStyle(el.querySelector("h2")).color,opacity:getComputedStyle(el).opacity,height:el.getBoundingClientRect().height}));
   assert.equal(style.background,"rgb(36, 33, 31)","Rewards background must be dark, not transparent");
   assert.match(style.gradient,/gradient/);
   assert.equal(style.color,"rgb(255, 255, 255)");
   assert.equal(style.opacity,"1");
   assert(style.height<165,"Rewards must remain compact");
   const quick=main.locator(".bb-account-quick a");
   assert.equal(await quick.count(),2);
   const boxes=await quick.evaluateAll(els=>els.map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,top:e.getBoundingClientRect().top})));
   assert(Math.abs(boxes[0].top-boxes[1].top)<1&&Math.abs(boxes[0].width-boxes[1].width)<1&&boxes.every(b=>b.height<=90),"Order tiles must align horizontally");
   assert.equal(await main.locator(".bb-account-group .bb-account-row").count(),4);
   async function checkFit(name){
    const dimensions=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,main:document.querySelector(".bb-account-main").scrollWidth,client:document.querySelector(".bb-account-main").clientWidth}));
    assert(dimensions.document<=dimensions.viewport+1 && dimensions.main<=dimensions.client+1,name+" has horizontal overflow");
    await page.screenshot({path:out+"/"+width+"-"+name+".png",fullPage:true,animations:"disabled"});
   }
   await checkFit("account");
   await main.getByRole("button",{name:"Edit profile",exact:true}).click();
   await main.getByRole("heading",{name:"Edit profile",exact:true}).waitFor();
   await main.getByRole("heading",{name:"Workplace",exact:true}).waitFor();
   await main.locator("#name").waitFor();
   assert.equal(await main.locator("#name").inputValue(),profile.name);
   await checkFit("edit");
   await main.getByRole("button",{name:"Back to account"}).click();
   await main.getByRole("button",{name:"Birthdays & special days"}).click();
   await main.locator("#date-of-birth").waitFor();
   await main.locator("#special-day-date").waitFor();
   assert.equal(await main.locator(".bb-account-date-placeholder").count(),2);
   await checkFit("celebrations");
   await main.getByRole("button",{name:"Back to account"}).click();
   await main.getByRole("button",{name:"Account & security"}).click();
   await main.getByRole("button",{name:"Update password"}).waitFor();
   assert(await main.getByRole("button",{name:"Update password"}).isDisabled());
   await main.getByRole("button",{name:"Delete my account"}).click();
   assert(await main.getByRole("button",{name:"Permanently delete account"}).isDisabled());
   await main.getByRole("button",{name:"Cancel",exact:true}).click();
   await checkFit("security");
   console.log("Account visual and navigation checks passed:",width);
  }finally{await context.close();}
 }
}finally{await browser.close();}
