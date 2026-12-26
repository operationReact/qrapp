import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out = process.env.SCREENSHOT_DIR || "account-evidence";
await mkdir(out,{recursive:true});
const location={id:1,name:"Meenakshi Towers",active:true,selectedByUser:true};
const company={id:2,name:"NIYE",active:true};
const profile={id:1,role:"CUSTOMER",name:"Sample Customer",phone:"+910000004670",defaultLocation:location,customerCompany:company};
const orderItems=[{itemId:101,name:"Healthy Oat Meal",quantity:2,price:50,isVeg:true},{itemId:102,name:"Chapathi Combo",quantity:1,price:80,isVeg:true}];
const fixtureOrder=(id,status,extra={})=>({id,orderNumber:`MEENAKSHI_TOWERS-20261221-000${id}`,locationId:1,locationName:location.name,createdAt:`2026-12-21T0${id}:00:00+05:30`,status,total:180,paymentStatus:"PAID",items:orderItems,...extra});
const fixtureOrders=[fixtureOrder(1,"ORDER_PLACED",{paymentStatus:"PENDING",cancellable:true}),fixtureOrder(2,"PRE_ORDERED",{preOrder:true,scheduledAt:"2026-12-23T11:30:00",cancellable:true}),fixtureOrder(3,"COMPLETED",{invoiceAvailable:true}),fixtureOrder(4,"CANCELLED",{preOrder:true,scheduledAt:"2026-12-23T12:30:00",refundStatus:"NOT_REQUIRED"}),fixtureOrder(5,"CANCELLED",{refundStatus:"PENDING",refundAmount:180,paymentMethod:"RAZORPAY"}),fixtureOrder(6,"PREPARING"),fixtureOrder(7,"READY")];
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
   const partyOrders = [
    {id:1,eventType:"Engagement",status:"ADVANCE_PENDING",estimatedTotalAmount:50,advanceRequiredAmount:15,numberOfPeople:50,eventDateTime:"2026-12-23T14:56:00",venue:"Hyderabad",menuItems:["Veg Biryani"]},
    {id:2,eventType:"Birthday",status:"ESTIMATE_SENT",estimatedTotalAmount:1000,advanceRequiredAmount:300,numberOfPeople:20,venue:"Hyderabad",menuItems:["Rice","Dal","Chapathi","Dessert"],menuItemDetails:[{itemName:"Rice",quotedPrice:12.5}],estimateNote:"Sample quote"},
    {id:3,eventType:"Team lunch",status:"DELIVERED",estimatedTotalAmount:1000,advancePaidAmount:300,balanceAmount:700,numberOfPeople:25},
    {id:4,eventType:"Reception",status:"NEW",numberOfPeople:40,eventDateTime:"2099-01-23T19:00:00",menuItems:["Samosa"]},
    {id:5,eventType:"Celebration",status:"CANCELLED",numberOfPeople:10},
   ];
   let partyMutations = 0;
   await context.route("https://api.broandbro.in/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, PUT, POST, DELETE, OPTIONS"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    const partyAction=path.match(/^\/party-order\/(\d+)\/(accept-estimate|reject|pay-advance|pay-balance|callback-request|cancel)$/);
    if(route.request().method()==="POST"&&partyAction){
      const order=partyOrders.find(item=>item.id===Number(partyAction[1]));
      const states={"accept-estimate":"ADVANCE_PENDING",reject:"REJECTED",cancel:"CANCELLED"};
      if(!order)return route.fulfill({status:404,headers});
      partyMutations++;
      if(partyAction[2]==="callback-request")order.callbackRequested=true;
      // Saying "I paid" only tells the team; they confirm it.
      else if(partyAction[2]==="pay-advance")order.advanceClaimedAt=new Date().toISOString();
      else if(partyAction[2]==="pay-balance")order.balanceClaimedAt=new Date().toISOString();
      else order.status=states[partyAction[2]];
      return route.fulfill({json:order,headers});
    }
    if(route.request().method()!=="GET")return route.fulfill({status:405,headers,body:"Fixture is read only"});
    const data=path==="/party-order/my-orders"?partyOrders:path==="/orders/me"?fixtureOrders:path==="/auth/me"?profile:path.includes("/customer-companies")?[company]:path.includes("/locations/public/search")?{content:[location],totalElements:1,page:0,hasNext:false}:path.includes("/locations")?[location]:path.includes("/wallet")?{balance:0}:[];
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
   assert.equal(await page.locator(".bb-customer-nav").count(),0);
   await page.getByRole("button",{name:"Open cart",exact:true}).first().waitFor();
   await main.getByRole("link",{name:/My Orders/}).click();
   const ordersPage=page.getByTestId("customer-orders");
   await ordersPage.waitFor();
   const cards=ordersPage.getByTestId("customer-order-card"), sheet=page.getByRole("dialog");
   await cards.first().waitFor();
   assert.equal(await cards.count(),3,"Earlier orders");await ordersPage.getByTestId("ready-board").getByText("#7",{exact:true}).waitFor();assert.equal(await ordersPage.locator(".mo-way li").count(),3,"On the way");
   assert.equal(await page.locator(".bb-customer-nav").count(),0);
   const filters=ordersPage.getByRole("group",{name:"Filter orders"});
   await filters.getByRole("button",{name:/Active\s*4/}).click();
   assert.equal(await cards.count(),4);
   await ordersPage.getByRole("button",{name:"To confirm 1",exact:true}).click();
   assert.equal(await cards.count(),1);
   await cards.first().click();await sheet.getByText("Waiting to confirm",{exact:true}).waitFor();
   await sheet.getByRole("button",{name:"Change time"}).waitFor();await sheet.getByRole("button",{name:"Close",exact:true}).click();await sheet.waitFor({state:"detached"});
   await filters.getByRole("button",{name:/Cancelled\s*2/}).click();
   assert.equal(await cards.count(),2);
   await cards.getByRole("button",{name:/on its way to your bank/}).click();
   await sheet.getByText("Refund started",{exact:true}).waitFor();await sheet.locator("summary").click();await sheet.getByText("Waiting for the bank",{exact:true}).waitFor();
   await sheet.getByRole("button",{name:"Close",exact:true}).click();await sheet.waitFor({state:"detached"});
   await cards.filter({hasText:/nothing.was.paid/}).locator(".mo-row-main").click();await sheet.getByText("Not paid, so no refund is due",{exact:true}).waitFor();
   await page.getByRole("dialog").getByText("MEENAKSHI_TOWERS-20261221-0004",{exact:true}).waitFor();
   await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();await sheet.waitFor({state:"detached"});
   await filters.getByRole("button",{name:/Collected\s*1/}).click();
   await cards.locator(".mo-row-main").click();
   await sheet.getByRole("button",{name:"Invoice"}).waitFor();await sheet.getByRole("button",{name:"Get help"}).waitFor();
   await page.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
   await cards.getByRole("button",{name:/again$/}).click();
   await page.getByRole("alertdialog").getByRole("button",{name:"Not now"}).click();
   await filters.getByRole("button",{name:/All\s*7/}).click();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Orders page must not overflow");
   const sizing=await filters.boundingBox();assert(sizing.height<=65,"Status filters must be one compact row");
   await page.screenshot({path:out+"/"+width+"-orders.png",fullPage:true,animations:"disabled"});
   await ordersPage.getByRole("link",{name:"Back to account"}).click();
   await main.waitFor();
   await main.getByRole("link",{name:/Party Orders/}).click();
   await page.getByRole("heading",{name:/Your\s*celebrations/}).waitFor();
   assert.equal(await page.locator(".bb-customer-nav").count(),0);
   const partyPage=page.getByTestId("customer-party-orders");
   const partyCards=partyPage.getByTestId("customer-party-order-card");
   await partyCards.nth(4).waitFor();
   const engagement=partyCards.filter({hasText:"Engagement"});
   await engagement.getByText("₹50 in all",{exact:true}).waitFor();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Party orders must not overflow");
   assert.equal(await page.locator("footer").count(),0,"No company footer on party orders");
   const events=await partyCards.evaluateAll(list=>list.filter(el=>!el.dataset.off).map(el=>[el.dataset.event,getComputedStyle(el.querySelector(".cl-cover")).backgroundColor]));
   assert.deepEqual(events.map(([event])=>event).sort(),["birthday","engagement","office","wedding"],"Each party is dressed for its event");
   assert.equal(new Set(events.map(([,colour])=>colour)).size,4,"Colours follow the event: "+events);
   await partyPage.locator(".cl-scene img").evaluateAll(list=>Promise.all(list.map(img=>img.decode())));
   await page.screenshot({path:out+"/"+width+"-party-orders.png",fullPage:true,animations:"disabled"});
   assert.equal(await partyCards.last().getAttribute("data-off"),"true","Cancelled parties come last");
   if(width===390){
     await engagement.getByRole("button",{name:"I paid the ₹15 advance"}).click();
     await page.getByRole("alertdialog").getByRole("button",{name:"Go back"}).click();
     assert.equal(partyMutations,0);
     await engagement.getByRole("button",{name:"Call me back"}).click();
     await engagement.getByText("We’ll call you",{exact:true}).waitFor();
     await engagement.getByRole("button",{name:"I paid the ₹15 advance"}).click();
     await page.getByRole("alertdialog").getByRole("button",{name:"Yes, I paid",exact:true}).click();
     await engagement.getByText("We’re checking your payment",{exact:true}).waitFor();
     assert.equal(await engagement.getByRole("button",{name:/Cancel|I paid/}).count(),0,"Nothing more to do while the team checks");
     const birthday=partyCards.filter({hasText:"Birthday"});
     await birthday.locator("summary").click();
     await birthday.getByText("₹12.5 a guest",{exact:true}).waitFor();
     await birthday.getByRole("button",{name:"Yes, book it"}).click();
     await page.getByRole("alertdialog").getByRole("button",{name:"Yes, book it"}).click();
     await birthday.getByRole("button",{name:"I paid the ₹300 advance"}).waitFor();
     const reception=partyCards.filter({hasText:"Reception"});
     await reception.getByText("days to go").waitFor();
     await reception.getByRole("button",{name:"Cancel",exact:true}).click();
     await page.getByRole("alertdialog").getByRole("button",{name:"Cancel party"}).click();
     await reception.getByText(/This party was cancelled/).waitFor();
     const lunch=partyCards.filter({hasText:"Team lunch"});
     await lunch.getByRole("button",{name:"I paid the ₹700 balance"}).click();
     await page.getByRole("alertdialog").getByRole("button",{name:"Yes, I paid",exact:true}).click();
     await lunch.getByText("We’re checking your payment",{exact:true}).waitFor();
     assert.equal(partyMutations,5);
   }
   await page.getByRole("link",{name:/New party/}).click();
   await page.waitForURL(url=>url.pathname==="/new-party-order");
   assert.equal(await page.locator(".bb-customer-nav").count(),0);
   await page.goto(origin+"/profile");
   await main.waitFor();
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
   if(width===390){
    await page.goto(origin+"/");
    const dock=page.getByTestId("storefront-bottom-nav");
    await dock.getByRole("link",{name:"Account",exact:true}).click();
    await main.waitFor();
    assert.equal(await page.locator(".bb-customer-nav").count(),0,"Home dock must unmount after Account click");
   }
   console.log("Account, order history and home-only navigation checks passed:",width);
  }finally{await context.close();}
 }
}finally{await browser.close();}
