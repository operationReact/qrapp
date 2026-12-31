import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4173";
const browser=await chromium.launch();
const owner={id:1,name:"Sample Owner",phone:"+919000000001",role:"SUPER_ADMIN",isSuperUser:true,token:"fixture-not-a-real-token"};
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS"};
const overview={invoices:[{model:"SELF_OPERATED",count:8,taxableAmount:10000,recordedGst:500}],locationExpenses:[{category:"RENT",scope:"COMPANY",amount:1000,count:1}],centralExpenses:[],pendingBills:{count:0,knownAmount:0,unknownAmount:0},reviewedCloses:[],gatewayEvidence:{charges:200,chargesGst:36,incompleteSettlements:0},payrollEvidence:[]};
const tax={taxableProfit:620000,baseTax:186000,surcharge:0,marginalRelief:0,cess:7440,estimatedTax:193440,balance:133440,excessAdvance:0,afterTaxBookProfit:426560};
try {
 for (const [width,height] of [[320,568],[1280,800]]) {
  const context=await browser.newContext({viewport:{width,height},locale:"en-IN",serviceWorkers:"block"});
  let postedTax,postedExpense,postedEstimate;
  await context.addInitScript(user=>localStorage.setItem("user",JSON.stringify(user)),owner);
  await context.route("https://api.broandbro.in/**",route=>{
   const req=route.request(),u=new URL(req.url()),give=json=>route.fulfill({json,headers});
   if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
   if(u.pathname==="/auth/me")return give(owner);
   if(u.pathname==="/api/locations/accessible")return give([{id:1,name:"Sample Court",code:"SAMPLE"}]);
   const sub=u.pathname.split("/api/admin/owner-accounting")[1];if(sub===undefined)return give([]);
   if(sub==="/overview")return give(overview);
   if(sub==="/ledger")return give({rows:[{source:"CENTRAL",id:1,expenseDate:"2026-12-31",payee:"Sample hosting",purpose:"Server hosting",category:"TECHNOLOGY",amount:250,locationName:"Head office",scope:"CENTRAL",treatment:"REVIEW_REQUIRED",attachment:false,voided:false}],more:false});
   if(sub==="/tax/calculate"){postedTax=req.postDataJSON();return give(tax);}
   if(sub==="/tax/estimates"&&req.method()==="POST"){postedEstimate=req.postDataJSON();return give({id:77,result:tax});}
   if(sub==="/tax/estimates")return give([]);
   if(sub==="/central"){postedExpense=req.postData();return give({id:12});}
   return give({});
  });
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(origin+"/admin/location-expenses");
  const main=page.getByTestId("owner-accounting");
  await main.getByRole("heading",{name:"Recorded expenses by category"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overview must not overflow");
  await main.getByRole("button",{name:"Income tax",exact:true}).click();
  await main.getByLabel("Reviewed annual book profit (₹)").fill("620000");
  await main.getByLabel("Advance income tax paid (₹)").fill("60000");
  await main.getByRole("button",{name:"Calculate tax",exact:true}).click();
  await main.getByText(/1,93,440/).waitFor();
  assert.equal(Number(postedTax.bookProfit),620000);
  await main.getByLabel("Reviewed P&L / CA evidence").fill("Reviewed projection demonstrator");
  await main.getByRole("button",{name:"Save estimate snapshot"}).click();
  await main.getByText("Saved estimate #77").waitFor();
  assert.equal(postedEstimate.evidence,"Reviewed projection demonstrator");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"tax screen must not overflow");
  await main.getByRole("button",{name:"Add expense",exact:true}).click();
  await main.getByLabel("Vendor / payee").fill("Hosting test");
  await main.getByLabel("Unique invoice / payment reference").fill("TEST-001");
  await main.getByLabel("Gross amount incl. non-recoverable GST (₹)").fill("250");
  await main.getByLabel("Business purpose").fill("Hosting");
  await main.getByRole("checkbox",{name:/This is a central expense/}).check();
  await main.getByRole("button",{name:"Save for review"}).click();
  await main.getByText("Sample hosting").waitFor();
  assert.ok(postedExpense.includes("TEST-001"));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"ledger must not overflow");
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log("owner accounting browser flows: ok");
} finally {await browser.close();}
