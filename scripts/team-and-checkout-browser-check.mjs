import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4173";
const out=process.env.SCREENSHOT_DIR;
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const location={id:1,name:"Meenakshi Towers",active:true,selectedByUser:true};
const company={id:2,name:"Fixture Company",active:true};
const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const add=(d,n)=>{const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
let first=add(day,2);while([0,6].includes(new Date(first+"T00:00:00Z").getUTCDay()))first=add(first,1);
const endpoint="/api/admin/location-staff";
const periods=[{id:"breakfast",name:"Breakfast",start:"08:00",end:"10:30",intervalMinutes:30},{id:"lunch",name:"Lunch",start:"11:30",end:"14:00",intervalMinutes:30},{id:"dinner",name:"Dinner",start:"18:00",end:"20:30",intervalMinutes:30}];
async function fixture(width,role){
 const profile={id:901,name:"Fixture User",role,isSuperUser:role==="SUPER_ADMIN",phone:"+919000000001",locations:[location],defaultLocation:location,customerCompany:company};
 const context=await browser.newContext({viewport:{width,height:844},timezoneId:"Asia/Kolkata",locale:"en-IN",reducedMotion:"reduce",serviceWorkers:"block"});
 await context.addInitScript(({profile,location})=>{
  if(!sessionStorage.getItem("team-fixture")){localStorage.setItem("user",JSON.stringify({...profile,info:profile,token:"fixture-not-a-real-token"}));localStorage.setItem("active-location",JSON.stringify(location));sessionStorage.setItem("team-fixture","1");}
  window.Razorpay=class{constructor(o){window.__fixturePayment=o.order_id}on(){}open(){window.__fixtureOpened=true;}};
 },{profile,location});
 let staff=[{id:12,name:"Fixture Manager",phone:"+919000000002",role:"MANAGER",active:true},{id:13,name:"Fixture Cook",phone:"+919000000003",role:"KITCHEN_STAFF",active:true}];
 let workdays=[],payload=null,passwordReset=false;
 await context.route("https://api.broandbro.in/**",async route=>{
  const url=new URL(route.request().url()),p=url.pathname,m=route.request().method();
  const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, PATCH, PUT, OPTIONS","access-control-allow-headers":"*"};
  if(m==="OPTIONS")return route.fulfill({status:204,headers});
  let data=[];
  if(p==="/auth/me")data=profile;
  else if(p.includes("/customer-companies"))data=[company];
  else if(p.includes("/locations/public/search"))data={content:[location],totalElements:1,page:0,hasNext:false};
  else if(p.includes("/locations"))data=[location];
  else if(p===endpoint){
   assert.equal(url.searchParams.get("locationId"),"1");
   if(m==="POST"){const f=route.request().postDataJSON();assert.equal(f.locationId,1);staff.push({id:14,name:f.name,phone:f.phone,role:f.role,active:true});data={id:14};}
   else data=staff;
  }else if(p===endpoint+"/workdays"){
   assert.equal(url.searchParams.get("locationId"),"1");
   const visible=workdays.filter(r=>r.workDate>=url.searchParams.get("from")&&r.workDate<=url.searchParams.get("to"));
   data={workdays:visible,estimatedGross:visible.reduce((sum,r)=>sum+(r.estimatedPay??0),0),incompleteRecords:visible.filter(r=>r.estimatedPay==null).length};
  }else if(p.startsWith(endpoint+"/")&&m!=="GET"){
   assert.equal(url.searchParams.get("locationId"),"1");
   const id=Number(p.split("/").at(-2)),body=route.request().postDataJSON();
   if(p.endsWith("/status"))staff=staff.map(s=>s.id===id?{...s,active:body.active}:s);
   if(p.endsWith("/password")){assert.equal(body.password,"FixtureReset123!");passwordReset=true;}
   if(p.endsWith("/workday")){const r={id:1,userId:id,workDate:body.date,...body,estimatedPay:body.status==="HALF_DAY"?Number(body.dailyRate)/2:body.status==="PRESENT"?Number(body.dailyRate):null};workdays=workdays.filter(w=>w.userId!==id||w.workDate!==body.date).concat(r);}
   return route.fulfill({status:204,headers});
  }else if(p==="/orders/pre-order/schedule"){
   const date=url.searchParams.get("date")||first,available=date>=first&&date<=add(day,7)&&![0,6].includes(new Date(date+"T00:00:00Z").getUTCDay());
   data={rules:{enabled:true,leadDays:1,capacity:0,cutoff:"18:00",weekends:false},earliestDate:first,maxDate:add(day,7),date,periods,slots:[{time:"08:00",period:"breakfast"},{time:"12:00",period:"lunch"},{time:"12:30",period:"lunch"},{time:"18:00",period:"dinner"}].map(s=>({...s,remaining:available?1:0,available}))};
  }else if(p==="/orders/pre-order/items")data=[{id:501,locationId:1,name:"Chapathi Combo",category:{id:1,name:"Lunch Meals"},available:true,price:80,isVeg:true,preorderMealPeriods:["lunch"],orderingAvailability:"BOTH"}];
  else if(p==="/api/payment/config")data={razorpayEnabled:true,walletEnabled:true,payAtStallEnabled:false};
  else if(p.includes("/wallet"))data={balance:0};
  else if(p==="/orders/pre-order"&&m==="POST"){payload=route.request().postDataJSON();data={orderId:999,orderNumber:"FIXTURE",payment:{key:"rzp_test_fixture",rzpOrderId:"order_fixture"}};}
  return route.fulfill({json:data,headers});
 });
 return {context,staff:()=>staff,workdays:()=>workdays,payload:()=>payload,passwordReset:()=>passwordReset};
}
async function fit(page,selector){const metrics=await page.locator(selector).evaluate(e=>{const b=e.getBoundingClientRect();return {scroll:e.scrollWidth,client:e.clientWidth,left:b.left,right:b.right,viewport:innerWidth};});assert(metrics.scroll<=metrics.client+1&&metrics.left>=-1&&metrics.right<=metrics.viewport+1,selector+" overflows: "+JSON.stringify(metrics));}
async function screenshot(page,width,label){await page.screenshot({path:out+"/"+width+"-"+label+".png",animations:"disabled"});}
try{
 for(const width of [320,390,1440]){
  const admin=await fixture(width,"SUPER_ADMIN");
  const page=await admin.context.newPage();
  await page.goto(origin+"/admin/location-staff");
  const directory=page.getByTestId("location-staff-workspace");
  await directory.getByText("Fixture Cook",{exact:true}).waitFor();
  await fit(page,".bb-team");
  await screenshot(page,width,"staff");
  await directory.getByRole("button",{name:"Add staff",exact:true}).click();
  await page.getByLabel("Full name").fill("New Fixture Staff");
  await page.getByLabel("WhatsApp number").fill("9000000004");
  await page.getByLabel("Initial password").fill("FixtureCreate123!");
  await fit(page,".bb-team-dialog");
  await page.getByRole("button",{name:"Create staff",exact:true}).click();
  await directory.getByText("New Fixture Staff",{exact:true}).waitFor();
  assert.equal(admin.staff().length,3);
  const row=directory.locator("article").filter({hasText:"New Fixture Staff"});
  await row.getByRole("button",{name:"Deactivate",exact:true}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await row.getByText("Inactive",{exact:true}).waitFor();
  assert.equal(admin.staff().find(s=>s.id===14).active,false);
  await row.getByRole("button",{name:"Reactivate",exact:true}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await row.getByText("Active",{exact:true}).waitFor();
  await row.getByRole("button",{name:"Reset password",exact:true}).click();
  await page.getByLabel("New password").fill("FixtureReset123!");
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await page.getByRole("dialog").waitFor({state:"hidden"});
  assert(admin.passwordReset());
  await page.goto(origin+"/admin/staff-attendance");
  const attendance=page.getByTestId("staff-attendance-workspace");
  const cook=attendance.locator("article").filter({hasText:"Fixture Cook"});
  await cook.getByRole("button",{name:"Mark",exact:true}).waitFor();
  await fit(page,".bb-team");await screenshot(page,width,"attendance");
  await cook.getByRole("button",{name:"Mark",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Present",exact:true}).click();
  await page.getByLabel("Shift start (IST)").fill("08:00");
  await page.getByLabel("Shift end (IST)").fill("17:00");
  await page.getByLabel("Agreed daily rate (₹)").fill("500");
  await screenshot(page,width,"mark-attendance");
  await page.getByRole("button",{name:"Save workday"}).click();
  await cook.getByText("Present",{exact:true}).waitFor();
  assert.equal(admin.workdays()[0].estimatedPay,500);
  await cook.getByRole("button",{name:"Edit",exact:true}).click();
  assert.equal(await page.getByLabel("Agreed daily rate (₹)").inputValue(),"500");
  await page.getByRole("dialog").getByRole("button",{name:"Half day",exact:true}).click();
  await page.getByRole("button",{name:"Save workday"}).click();
  await cook.getByText("Half day",{exact:true}).waitFor();
  assert.equal(admin.workdays().length,1);assert.equal(admin.workdays()[0].estimatedPay,250);
  await attendance.getByRole("tab",{name:"Monthly review"}).click();
  await attendance.getByText("₹250.00",{exact:true}).first().waitFor();
  await screenshot(page,width,"monthly-review");
  await attendance.getByRole("tab",{name:"Daily attendance"}).click();
  await attendance.getByRole("button",{name:"Next day"}).click();
  await cook.getByRole("button",{name:"Mark",exact:true}).click();
  assert(await page.getByRole("dialog").getByRole("button",{name:"Present",exact:true}).isDisabled());
  await admin.context.close();
  const customer=await fixture(width,"CUSTOMER"),cp=await customer.context.newPage();
  await cp.goto(origin+"/pre-orders");
  await cp.getByRole("tab",{name:/Lunch/}).click();
  await cp.getByRole("button",{name:"Add one Chapathi Combo",exact:true}).click();
  await cp.getByTestId("preorder-checkout").click();
  await cp.getByRole("heading",{name:"Review order",exact:true}).waitFor();
  await fit(cp,".bb-review-v2");
  await cp.getByRole("button",{name:"Add one more Chapathi Combo"}).click();
  assert.match(await cp.getByTestId("preorder-checkout").innerText(),/₹160/);
  assert(await cp.getByRole("button",{name:/Bro & Bro Wallet/}).isDisabled());
  assert.equal(customer.payload(),null);
  await screenshot(cp,width,"review");
  await cp.getByTestId("preorder-checkout").click();
  await cp.waitForFunction(()=>window.__fixtureOpened===true);
  assert.equal(customer.payload().items[0].quantity,2);
  assert.equal(customer.payload().locationId,1);
  await customer.context.close();
  console.log("Staff, attendance and checkout passed:",width);
 }
}finally{await browser.close()}
