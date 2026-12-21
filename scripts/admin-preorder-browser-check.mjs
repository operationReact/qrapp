import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4173";
const out=process.env.SCREENSHOT_DIR;
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
try {
  for(const [width,height] of [[320,568],[390,844],[768,1024],[1440,900]]) {
    const location={id:1,name:"Meenakshi Towers",active:true};
    const profile={id:901,name:"Fixture Admin",role:"SUPER_ADMIN",isSuperUser:true,locations:[location],defaultLocation:location};
    const context=await browser.newContext({viewport:{width,height},timezoneId:"Asia/Kolkata",reducedMotion:"reduce",serviceWorkers:"block"});
    await context.addInitScript(({profile,location})=>{
      localStorage.setItem("user",JSON.stringify({...profile,info:profile,token:"fixture-not-a-real-token"}));
      localStorage.setItem("active-location",JSON.stringify(location));
    },{profile,location});
    let dishes=Array.from({length:63},(_,i)=>({id:i+1,name:i?"Dish "+(i+1):"Chapathi Combo",category:"Lunch Meals",available:true,hidden:false,orderingAvailability:"BOTH",mealPeriods:[]}));
    let rules={enabled:true,leadDays:1,capacity:0,cutoff:"18:00",weekends:false};
    let periods=[{id:"breakfast",name:"Breakfast",start:"08:00",end:"10:30",intervalMinutes:30},{id:"lunch",name:"Lunch",start:"11:30",end:"14:00",intervalMinutes:30},{id:"dinner",name:"Dinner",start:"18:00",end:"20:30",intervalMinutes:30}];
    await context.route("https://api.broandbro.in/**",async route=>{
      const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
      const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, PATCH, PUT, OPTIONS","access-control-allow-headers":"*"};
      if(method==="OPTIONS")return route.fulfill({status:204,headers});
      let data=[];
      if(path==="/auth/me")data=profile;
      else if(path.startsWith("/api/locations"))data=[location];
      else if(path==="/admin/pre-orders")data={content:[],totalElements:0,totalPages:0};
      else if(path==="/admin/pre-orders/dashboard")data={pendingPreOrders:0,todayPreOrders:0,tomorrowPreOrders:0,overduePreOrders:0};
      else if(path==="/menu/ordering-availability"||path==="/menu/preorder-meal-periods"){
        assert.equal(url.searchParams.get("locationId"),"1");
        if(method==="PATCH"){
          const body=route.request().postDataJSON();
          dishes=dishes.map(d=>body.itemIds.includes(d.id)?{...d,...(path.endsWith("meal-periods")?{mealPeriods:body.mealPeriods}:{orderingAvailability:body.orderingAvailability})}:d);
        }
        data=dishes;
      }else if(path==="/admin/pre-orders/rules"){
        if(method==="PATCH")rules=route.request().postDataJSON();
        data=rules;
      }else if(path==="/admin/pre-orders/meal-periods"){
        if(method==="PUT")periods=route.request().postDataJSON();
        data=periods;
      }
      return route.fulfill({json:data,headers});
    });
    const page=await context.newPage();
    await page.goto(origin+"/admin/pre-orders");
    await page.locator(".bb-ap-action-strip").getByRole("button",{name:"Menu",exact:true}).click();
    await page.locator(".bb-ap-dish").first().waitFor();
    assert.equal(await page.locator(".bb-ap-dish").count(),63);
    assert((await page.locator(".bb-ap-list").boundingBox()).height>height*.43,"List must occupy substantial screen height");
    assert(await page.locator(".bb-ap-dialog").evaluate(e=>{const b=e.getBoundingClientRect();return e.scrollWidth<=e.clientWidth+1&&b.left>=-1&&b.top>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1;}),"Dialog must be fully inside viewport");
    await page.screenshot({path:out+"/"+width+"-initial-menu.png"});
    await page.getByRole("button",{name:"Chapathi Combo: Lunch",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Chapathi Combo: Lunch"]')?.getAttribute("aria-pressed")==="true");
    assert.deepEqual(dishes[0].mealPeriods,["lunch"]);
    await page.getByRole("checkbox",{name:"Select Chapathi Combo",exact:true}).check();
    await page.getByRole("button",{name:"Assign meals",exact:true}).click();
    assert(await page.getByRole("button",{name:"Apply changes"}).isDisabled());
    await page.locator(".bb-ap-bulk").getByRole("button",{name:"Dinner",exact:true}).click();
    await page.getByRole("button",{name:"Apply changes"}).click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Chapathi Combo: Dinner"]')?.getAttribute("aria-pressed")==="true");
    assert.deepEqual(dishes[0].mealPeriods,["dinner"]);
    await page.locator(".bb-ap-dish").first().locator(".bb-ap-mode").click();
    await page.locator(".bb-ap-bulk").getByRole("button",{name:"Pre-order only",exact:true}).click();
    await page.getByRole("button",{name:"Apply changes"}).click();
    await page.waitForFunction(()=>document.querySelector(".bb-ap-dish .bb-ap-mode")?.dataset.mode==="PREORDER_ONLY");
    assert.equal(dishes[0].orderingAvailability,"PREORDER_ONLY");
    await page.getByRole("textbox",{name:"Search dishes"}).fill("Chapathi");
    assert.equal(await page.locator(".bb-ap-dish").count(),1);
    await page.getByRole("button",{name:"Clear search"}).click();
    await page.screenshot({path:out+"/"+width+"-menu.png"});
    await page.getByRole("button",{name:"Close menu"}).click();
    await page.locator(".bb-ap-action-strip").getByRole("button",{name:"Settings",exact:true}).click();
    await page.getByRole("tab",{name:"Pickup windows"}).click();
    assert(await page.getByLabel("First slot").first().evaluate(e=>e.getBoundingClientRect().width>=100),"Native pickup time must be readable");
    await page.getByLabel("First slot").first().fill("08:15");
    await Promise.all([page.waitForResponse(r=>r.url().includes("/admin/pre-orders/meal-periods")&&r.request().method()==="PUT"&&r.ok()),page.getByRole("button",{name:"Save pickup windows"}).click()]);
    await page.waitForFunction(()=>document.querySelector(".bb-ap-period-fields input")?.value==="08:15");
    assert.equal(periods[0].start,"08:15");
    await page.screenshot({path:out+"/"+width+"-windows.png"});
    await page.getByRole("tab",{name:"Booking rules"}).click();
    assert.equal(await page.getByText("No order limit per pickup time.").count(),1);
    await page.getByLabel("Advance notice (days)").fill("2");
    await Promise.all([page.waitForResponse(r=>r.url().includes("/admin/pre-orders/rules")&&r.request().method()==="PATCH"&&r.ok()),page.getByRole("button",{name:"Save rules"}).click()]);
    await page.getByRole("button",{name:"Save rules"}).waitFor();
    await page.waitForFunction(()=>document.querySelector(".bb-ap-settings-save button[type=submit]")?.disabled);
    assert.equal(rules.capacity,0);
    assert.equal(rules.leadDays,2);
    assert.equal(rules.weekends,false);
    await page.screenshot({path:out+"/"+width+"-rules.png"});
    await context.close();
    console.log("Admin preorder viewport passed:",width,height);
  }
} finally {await browser.close();}
