import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const out=process.env.SCREENSHOT_DIR;
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const token="A".repeat(43);
const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4173";
try {
 for(const width of [360,390,1440]){
  const context=await browser.newContext({viewport:{width,height:width<500?844:900},serviceWorkers:"block"});
  const submissions=[];
  await context.route("https://api.broandbro.in/**",async route=>{
   const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
   if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith("/application"))return route.fulfill({json:{locationName:"Meenakshi Towers",contact_name:"Sample Operator",phone:"+919876543210",email:"fixture@example.invalid",invited_business:"Sample Food Services"},headers});
   if(path.endsWith("/activation"))return route.fulfill({json:{locationName:"Meenakshi Towers",legalName:"Sample Food Services",phone:"+919876543210",platformCommission:5,spaceCommission:8,settlementCycle:"WEEKLY",agreementReference:"TEST-1"},headers});
   if(path.endsWith("/submit")||path.endsWith("/activate")){submissions.push({path,body:route.request().postDataJSON()});return route.fulfill({json:{status:"OK"},headers});}
   return route.fulfill({json:[],headers});
  });
  const page=await context.newPage();
  const screenshot=async name=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow");await page.screenshot({path:out+"/"+width+"-"+name+".png",fullPage:true,animations:"disabled"});};
  await page.goto(origin+"/operator-onboarding#token="+token);
  await page.getByRole("heading",{name:"Welcome to Bro & Bro",exact:true}).waitFor();
  await screenshot("welcome");await page.getByRole("button",{name:"Get started"}).click();
  await page.getByLabel("Business type").selectOption("OTHER");
  await page.getByLabel("Registered business address").fill("Sample address, Hyderabad");
  await screenshot("details");await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByRole("heading",{name:"Set up your payout account"}).waitFor();
  await page.getByLabel("Account holder name").fill("Fixture Services");
  await page.getByLabel("Bank name").fill("Fixture Bank");
  await page.getByLabel("Account number",{exact:false}).first().fill("000000123456");
  await page.getByLabel("Confirm account number").fill("000000123455");
  await page.getByLabel("IFSC code").fill("TEST0123456");
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Account numbers do not match."}).waitFor();
  await page.getByLabel("Confirm account number").fill("000000123456");
  await screenshot("payout-bank");
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByRole("heading",{name:"Review your application"}).waitFor();
  assert.equal(await page.getByText("000000123456",{exact:true}).count(),0);
  assert.equal(submissions.length,0);
  await page.getByRole("button",{name:"Edit",exact:true}).first().click();
  assert.equal(await page.getByLabel("Registered business address").inputValue(),"Sample address, Hyderabad");
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByRole("checkbox").check();
  await screenshot("review");await page.getByRole("button",{name:"Submit application"}).click();
  await page.getByRole("heading",{name:"Application submitted"}).waitFor();
  assert.equal(submissions[0].body.token,token);assert.equal(submissions[0].body.declaration,true);assert.equal(submissions[0].body.accountNumber,"000000123456");
  await page.goto(origin+"/operator-onboarding#mode=activate&token="+token);
  await page.getByRole("heading",{name:"Your admin account is ready"}).waitFor();
  await page.getByRole("button",{name:"Get started"}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await page.getByLabel("Create password").fill("fixture-password-123");
  await page.getByLabel("Confirm password").fill("fixture-password-123");
  await screenshot("activation");await page.getByRole("button",{name:"Activate account"}).click();
  await page.getByRole("heading",{name:"Your account is active"}).waitFor();
  assert.equal(submissions[1].body.accepted,true);
  assert.equal(await page.getByRole("link",{name:"Continue to Operator Login"}).getAttribute("href"),"/login");
  await context.close();
 }
}finally{await browser.close();}
