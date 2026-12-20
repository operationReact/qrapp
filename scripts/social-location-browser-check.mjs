import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const out=process.env.SCREENSHOT_DIR;
assert(out); await mkdir(out,{recursive:true});
const origin=process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const locations=[{id:1,name:"Meenakshi Towers",active:true,latitude:17.44,longitude:78.37},{id:2,name:"Mindspace",active:true,latitude:17.45,longitude:78.38},{id:3,name:"Pragati Nagar",active:true}];
const browser=await chromium.launch({headless:true});
try {
 for(const [width,height] of [[320,568],[390,844],[768,1024]]) {
  for(const provider of ["Google","Apple"]) {
   const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:"light",serviceWorkers:"block",reducedMotion:"reduce",geolocation:{latitude:17.45,longitude:78.38},permissions:["geolocation"]});
   try {
    if(provider==="Apple") await context.addInitScript(()=>Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition(success,error){error({code:1});}}}));
    await context.route("https://accounts.google.com/gsi/client",route=>route.fulfill({contentType:"application/javascript",body:`window.google={accounts:{id:{initialize(c){window.__config=c},renderButton(host){const b=document.createElement("button");b.textContent="Continue with Google";b.onclick=()=>window.__config.callback({credential:"fixture"});host.append(b)}}}}`}));
    await context.route("https://appleid.cdn-apple.com/**",route=>route.fulfill({contentType:"application/javascript",body:`window.AppleID={auth:{init(){},async signIn(){return {authorization:{code:"fixture",id_token:"fixture",state:"fixture"}}}}}`}));
    await context.route("https://api.broandbro.in/**",async route=>{
     const url=new URL(route.request().url());
     const cors={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
     if(route.request().method()==="OPTIONS") return route.fulfill({status:204,headers:cors});
     const path=url.pathname;
     const data=path==="/orders/pre-order/schedule"?{rules:{enabled:false,leadDays:1,capacity:30,cutoff:"18:00",weekends:false},earliestDate:"2099-01-01",maxDate:"2099-01-07",date:"2099-01-01",periods:[],slots:[]}:path==="/orders/pre-order/items"?[{id:501,locationId:1,name:"Exclusive fixture meal",available:true,price:120,preorderMealPeriods:["lunch"],tag:{name:"PreOrderOnly"}}]:path==="/api/locations/1/customer-companies"?[{id:10,name:"Fixture Company",active:true}]:path==="/api/payment/config"?{razorpayEnabled:true,walletEnabled:false,payAtStallEnabled:false}:path==="/auth/register/request-otp"?{success:true,message:"Code sent"}:path==="/auth/google/challenge"?{enabled:true,clientId:"fixture.apps.googleusercontent.com",nonce:"fixture"}:path==="/auth/apple/challenge"?{enabled:true,clientId:"fixture",redirectUri:origin+"/login",nonce:"fixture",state:"fixture"}:path==="/auth/google/exchange"||path==="/auth/apple/exchange"?{status:"mobile_verification_required",ticket:"fixture-"+provider,name:"Test"}:path==="/api/locations/public"?locations:path==="/api/locations/public/search"?{content:locations,totalElements:3,page:0,hasNext:false}:[];
     await route.fulfill({json:data,headers:cors});
    });
    const page=await context.newPage();
    await page.goto(origin+"/login");
    await page.getByRole("button",{name:/^(Order Food|Customer Login)\b/}).click();
    await page.getByRole("button",{name:"Continue with "+provider,exact:true}).click();
    const dialog=page.getByRole("dialog");
    await dialog.getByRole("heading",{name:"Choose your food court"}).waitFor();
    assert.equal(await page.locator(".loc-landing-editorial").count(),0,"Social location selection does not restore the archived landing");
    await dialog.getByText(provider+" confirmed",{exact:true}).waitFor();
    const options=dialog.locator(".bb-social-location-option");
    await options.last().waitFor();
    assert.equal(await options.count(),3);
    assert.equal(await dialog.getByRole("button",{name:"Select a food court",exact:true}).isDisabled(),true);
    await dialog.getByRole("button",{name:/Use current location/}).click();
    if(provider==="Google"){
     await dialog.getByText(/Nearest food courts/).waitFor();
     assert.match(await options.first().innerText(),/Mindspace/);
     assert.equal(await dialog.locator('[aria-pressed="true"]').count(),0);
     await dialog.getByText("Distance unavailable",{exact:true}).waitFor();
    }else await dialog.getByRole("status").filter({hasText:/Location permission is off/}).waitFor();
    await dialog.getByRole("button",{name:/Meenakshi Towers/}).click();
    const next=dialog.getByRole("button",{name:"Continue to menu",exact:true});
    assert.equal(await next.isEnabled(),true);
    const geometry=await next.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,height:r.height,bg:s.backgroundColor,color:s.color};});
    assert(geometry.visible&&geometry.height>=44,JSON.stringify(geometry));
    assert.equal(geometry.bg,"rgb(229, 29, 49)");
    assert.equal(geometry.color,"rgb(255, 255, 255)");
    await page.screenshot({path:out+"/"+width+"x"+height+"-"+provider+".png",animations:"disabled"});
    const menu=page.waitForRequest(req=>{const u=new URL(req.url());return u.pathname==="/menu"&&u.searchParams.get("locationId")==="1";});
    await next.click();
    await dialog.waitFor({state:"hidden"});
    await menu;
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem("active-location")||"null")?.id===1);
    assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("bb-social-link-v1")).locationConfirmed),true);
    await page.reload();
    await page.locator(".bb-social-location-dialog").waitFor({state:"hidden"});
    // Menu and Account remain usable before the first checkout.
    assert.equal(await page.getByRole("heading",{name:"Complete your profile",exact:true}).count(),0);
    await page.goto(origin+"/profile");
    await page.getByRole("heading",{name:"My Account",exact:true}).waitFor();
    assert.equal(await page.getByText("Complete your profile",{exact:true}).count(),0);
    await page.getByRole("button",{name:"Explore menu"}).click();
    await page.waitForURL(origin+"/");
    // Upcoming pre-order is informational; social verification remains deferred to real checkout.
    const hero=page.locator(".customer-home-hero");
    await hero.waitFor();
    const firstCampaign=hero.getByRole("button",{name:"Show campaign 1",exact:true});
    if(await firstCampaign.count())await firstCampaign.click();
    await hero.locator('[data-campaign-active="true"]').getByRole("button",{name:"Explore pre-orders",exact:true}).click();
    await page.getByRole("heading",{name:"Pre-order",exact:true}).waitFor();
    assert.equal(await page.getByTestId("preorder-checkout").count(),1);
    assert.equal(await page.getByRole("heading",{name:"Complete your profile",exact:true}).count(),0);
    await page.getByRole("button",{name:"Back",exact:true}).click();
    await page.waitForURL(origin+"/");
    // Fixture cart; no real order or payment.
    await page.evaluate(()=>localStorage.setItem("bro_cart_1",JSON.stringify([{id:101,name:"Fixture meal",price:99,quantity:1,locationId:1,lineKey:"101",isVeg:true}])));
    await page.goto(origin+"/cart");
    await page.getByRole("button",{name:"Complete profile & continue",exact:false}).click();
    await page.getByRole("heading",{name:"Complete your profile",exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/register");
    const verify=page.getByRole("button",{name:"Verify & continue",exact:true});
    await verify.waitFor();
    assert(await verify.isEnabled(),"Missing data must not make the action disappear");
    await verify.click();
    await page.getByText("Please accept the Terms & Conditions and Privacy Policy to create your account.",{exact:true}).first().waitFor();
    await page.getByRole("link",{name:"Sign in instead",exact:true}).click();
    await page.getByRole("heading",{name:"Welcome back",exact:true}).waitFor();
    await page.getByRole("button",{name:"Verify WhatsApp number",exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/login");
    await page.getByPlaceholder("10-digit mobile number").fill("9876543210");
    assert.equal(await page.getByPlaceholder("10-digit mobile number").inputValue(),"9876543210");
    await page.getByRole("button",{name:"Create an account",exact:true}).click();
    await page.getByRole("heading",{name:"Complete your profile",exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector("#social-mobile")?.value==="9876543210");
    assert.equal(await page.locator("#social-mobile").inputValue(),"9876543210");
    await page.locator("#social-company").selectOption("10");
    const terms=page.getByRole("checkbox",{name:"Accept Terms & Conditions and Privacy Policy",exact:true});
    await terms.click();
    assert.equal(await terms.isChecked(),true,"Customer must explicitly accept the terms");
    const otpRequest=page.waitForRequest(req=>new URL(req.url()).pathname==="/auth/register/request-otp"&&req.method()==="POST");
    await page.getByRole("button",{name:"Verify & continue",exact:true}).click();
    const payload=(await otpRequest).postDataJSON();
    assert.equal(String(payload.defaultLocationId),"1");
    assert.equal(payload.customerCompanyId,10);
    assert.equal(payload.phoneNumber,"9876543210");
    assert.equal(payload.googleLinkTicket,"fixture-"+provider);
    assert.equal(payload.termsAccepted,true);
    await page.getByRole("dialog").getByRole("heading",{name:"Verify your number",exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("bro_cart_1")||"[]")[0]?.id),101,"Cart stays saved during verification");
    console.log("Verified "+provider+" onboarding "+width+"x"+height);
   } finally {await context.close();}
  }
 }
} finally {await browser.close();}
