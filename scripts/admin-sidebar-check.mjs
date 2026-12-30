import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out = process.env.SCREENSHOT_DIR;
const baseline = process.env.BASELINE === "1";
assert(out);
await mkdir(out,{recursive:true});
const browser = await chromium.launch({headless:true});
const locations=[{id:1,name:"Meenakshi Towers",active:true},{id:2,name:"Mindspace — Long Corporate Campus Location",active:true}];
const dashboard={totalOrders:8,placedOrders:2,delayedOrders:1,liveOrders:3,liveOrdersQueue:[],attentionOrders:[]};
const viewports=[[320,568],[360,800],[390,844],[412,915],[768,1024],[1024,768],[1440,900],[1920,1080]];
async function fixture(width,height,role="SUPER_ADMIN") {
  const profile={id:901,name:"Sample Administrator With A Long Name",role,isAdmin:role==="ADMIN",isSuperUser:role==="SUPER_ADMIN",locations,defaultLocation:locations[0]};
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:"en-IN",timezoneId:"Asia/Kolkata",reducedMotion:"reduce",serviceWorkers:"block"});
  await context.addInitScript(({profile,location})=>{
    localStorage.setItem("user",JSON.stringify({...profile,info:profile,token:"fixture-not-a-real-token"}));
    if(!localStorage.getItem("active-location")) localStorage.setItem("active-location",JSON.stringify(location));
  },{profile,location:locations[0]});
  let reviewStatus="PENDING";
  const mrpCategories=[{id:61,name:"Biscuits",imageUrl:null},{id:62,name:"Drinks",imageUrl:null}];
  const mrpPreview="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const modes=new Map();
  const blocks=new Map();
  const families=new Map();
  const familyRelationships=new Map();
  const operatorRows=[], onboardingRows=[];
  await context.route("https://api.broandbro.in/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS","access-control-allow-headers":"*"};
    if(route.request().method()==="OPTIONS") return route.fulfill({status:204,headers});
    if(path==="/api/mrp-product/admin/categories" && route.request().method()==="GET") return route.fulfill({json:mrpCategories,headers});
    if(path==="/api/mrp-product/admin/products") return route.fulfill({json:{content:[],totalElements:1},headers});
    if(path==="/categories/61/generate-image" && route.request().method()==="POST"){
      assert.equal(new URL(route.request().url()).searchParams.get("locationId"),"1");
      return route.fulfill({json:{categoryId:61,imageUrl:mrpPreview},headers});
    }
    if(path==="/categories/61/apply-generated-image" && route.request().method()==="POST"){
      assert.equal(new URL(route.request().url()).searchParams.get("locationId"),"1");
      assert.equal(route.request().postDataJSON().imageUrl,mrpPreview);
      mrpCategories[0].imageUrl=mrpPreview;
      return route.fulfill({json:mrpCategories[0],headers});
    }
    if(path==="/api/admin/growth/suggestions/501/review"&&route.request().method()==="POST"){
      reviewStatus=route.request().postDataJSON().action==="ACCEPT"?"ACCEPTED":"REJECTED";
      return route.fulfill({json:{id:501,status:reviewStatus},headers});
    }
    if(path==="/api/admin/growth/family-relationships"){
      const loc=new URL(route.request().url()).searchParams.get("locationId");
      const current=familyRelationships.get(loc)||"AUTOMATIC";
      const view=decision=>({from:"BIRYANI",to:"RAITA",defaultAllowed:true,decision,allowed:decision!=="BLOCK"});
      if(route.request().method()==="PUT"){
        const payload=route.request().postDataJSON();
        familyRelationships.set(loc,payload.decision);
        return route.fulfill({json:view(payload.decision),headers});
      }
      return route.fulfill({json:{families:["BIRYANI","RAITA","TEA","BAKERY"],relationships:[view(current)]},headers});
    }
    if(path.startsWith("/api/admin/growth/product-families")){
      const loc=new URL(route.request().url()).searchParams.get("locationId");
      const view=()=>({itemId:103,name:"House Special",inferredFamily:"UNKNOWN",effectiveFamily:families.get(loc)||"UNKNOWN",overrideFamily:families.get(loc)||null,combo:false});
      if(route.request().method()==="PUT"){
        const value=route.request().postDataJSON().family;
        if(value==null)families.delete(loc);else families.set(loc,value);
        return route.fulfill({json:view(),headers});
      }
      return route.fulfill({json:{families:["UNKNOWN","BIRYANI","TEA","RAITA"],items:[view()],truncated:false},headers});
    }
    if(path==="/api/admin/growth/recommendation-blocks"){
      const url=new URL(route.request().url());const loc=url.searchParams.get("locationId");
      const current=blocks.get(loc)||[];
      if(route.request().method()==="POST"){
        const pair=route.request().postDataJSON();
        const block={...pair,sourceName:"Chicken Biryani",targetName:"Raita"};
        blocks.set(loc,[...current,block]);return route.fulfill({json:block,headers});
      }
      if(route.request().method()==="DELETE"){
        blocks.set(loc,current.filter(b=>String(b.sourceItemId)!==url.searchParams.get("sourceItemId")||String(b.targetItemId)!==url.searchParams.get("targetItemId")));
        return route.fulfill({status:204,headers});
      }
      return route.fulfill({json:current,headers});
    }
    if(path==="/api/admin/growth/recommendation-policy"||path==="/api/admin/growth/recommendation-policy/enabled"){
      const loc=new URL(route.request().url()).searchParams.get("locationId");
      const state=modes.get(loc)||{enabled:true,preferredMode:"BALANCED"};
      if(route.request().method()==="PUT")state.preferredMode=route.request().postDataJSON().mode;
      if(route.request().method()==="PATCH")state.enabled=route.request().postDataJSON().enabled;
      modes.set(loc,state);
      const mode=state.enabled?state.preferredMode:"OFF";
      return route.fulfill({json:{...state,mode,maxResults:mode==="OFF"?0:mode==="GENTLE"?1:2,percent:mode==="OFF"?0:mode==="GENTLE"?20:30,smallBasketCap:mode==="OFF"?0:mode==="GENTLE"?20:30},headers});
    }
    if(path==="/api/admin/operating-models/operators"&&route.request().method()==="POST"){
      const data=route.request().postDataJSON();operatorRows.push({id:21,...data});return route.fulfill({json:{id:21},headers});
    }
    if(path==="/api/admin/operator-onboarding/31/email"&&route.request().method()==="POST"){
      assert.deepEqual(route.request().postDataJSON(),{token:"A".repeat(43)});
      return route.fulfill({json:{status:"ACCEPTED"},headers});
    }
    if(path==="/api/admin/operator-terms") return route.fulfill({json:{version:1,body:"1. Sample\nSample wording",signerName:"Sample Owner",signerTitle:"Director",approvedAt:"2026-12-29T00:00:00Z",company:{name:"Sample Owner",title:"Director"},cc:[]},headers});
    if(path==="/api/admin/operator-onboarding"&&route.request().method()==="POST"){
      const data=route.request().postDataJSON();onboardingRows.push({id:31,...data,cc:"",online:true,emailStatus:"EMAIL_ACCEPTED",locationName:locations.find(l=>l.id===data.locationId)?.name,status:"INVITED",inviteExpiresAt:"2027-01-01T00:00:00Z"});return route.fulfill({json:{id:31,token:"A".repeat(43)},headers});
    }
    if(path.startsWith("/api/admin/expense-bills")) return route.fulfill({json:path.endsWith("/history")?{expenses:[],more:false}:[],headers});
    if(path.startsWith("/api/admin/location-ingredients")||path.startsWith("/api/admin/location-expenses")||path.startsWith("/api/admin/location-staff")){
      assert.equal(new URL(route.request().url()).searchParams.get("locationId"),"1","Admin operational API must retain the selected location");
      const method=route.request().method();
      const key=path.replace("/api/admin/","");
      if(method!=="GET") return route.fulfill({status:200,json:{id:1,profit:375,gross:1000,net:900},headers});
      const json=key==="location-ingredients"?{ingredients:[{id:11,name:"Rice",unit:"KG",onHand:10,lowThreshold:1,averageUnitCost:100}],pendingConsumption:[{orderId:101,ingredientCount:1,status:"COMPLETED",unconfiguredItemLines:0}]}:
        key==="location-ingredients/menu"?[{id:101,name:"Chicken Biryani"}]:
        key==="location-ingredients/recipes"?[{menuItemId:101,ingredientId:11,quantity:0.25}]:
        key.includes("/preview")?[{name:"Rice",unit:"KG",quantity:0.25,onHand:10,averageUnitCost:100}]:
        key==="location-expenses"?{expenses:[],categories:[],total:0,listLimit:200}:
        key==="location-expenses/profitability"?{estimateAvailable:true,estimatedContribution:370,eligibleOrders:1,excludedOrders:0,missingCostLines:0,estimatedCostLines:0,eligibleSales:1000,estimatedItemCost:400,platformCommission:100,spaceCommission:50,recordedOverhead:80,potentiallyOverlappingExpenses:0}:
        key==="location-expenses/reconciliation"?{settledSales:1000,refundSalesReversal:0,netSettledSales:1000,netPlatformCommission:100,netSpaceCommission:50,commissionTax:0,gatewayFees:10,recordedIngredientConsumption:300,recordedIngredientWastage:20,absoluteStockAdjustments:0,recordedOverhead:200,withholding:0,collectionAdjustment:0,approvedPayable:840,approvedStatements:1,unapprovedStatements:0,boundaryStatements:0,unsettledAttributedOrders:0,unknownGatewayStatements:0}:
        key==="location-staff"?[{id:12,name:"Fixture Manager",role:"MANAGER",phone:"0000000000",active:true}]:
        key==="location-staff/workdays"?{workdays:[{id:1,userId:12,workDate:"2026-12-01",status:"PRESENT",dailyRate:500,estimatedPay:500}],estimatedGross:500,incompleteRecords:0}:
        key.includes("pay-policy-draft")?{available:true,policyId:1,paidDays:1,unrecordedCalendarDays:30,unmarkedDays:0,basePay:500,overtimeRate:100,pf:0,esi:0,tds:0,professionalTax:0}:[];
      return route.fulfill({json,headers});
    }
    const json=path==="/api/admin/operating-models/operators"?operatorRows:
      path==="/api/admin/operating-models/locations"?locations.map(l=>({...l,operatingModel:null})):
      path==="/api/admin/operator-onboarding"?onboardingRows:
      path==="/auth/me"?profile:
      path==="/api/admin/growth/suggestions"?[{id:501,itemAName:"Chicken Biryani",itemBName:"Raita",coCount:12,confidence:0.4,status:reviewStatus}]:
      path.startsWith("/api/locations")?locations:
      path==="/menu"?[{id:101,name:"Chicken Biryani",price:200,available:true},{id:102,name:"Raita",price:25,available:true}]:
      path==="/api/admin/growth/rec-analytics"?{recommendationViews:100,overallAcceptanceRate:25,attributedPaidOrders:12,attributedPaidUnits:14,attributedNetRevenue:280,mostAcceptedPairings:[{sourceItemId:101,sourceItemName:"Chicken Biryani",recommendedItemId:102,recommendedItemName:"Raita",acceptances:25}]}:
      path==="/api/recommendations/cart"?modes.get(String(route.request().postDataJSON().locationId))?.enabled===false?{resolvedBy:"RECOMMENDATIONS_DISABLED",suggestions:[]} : (blocks.get(String(route.request().postDataJSON().locationId))||[]).some(b=>b.sourceItemId===101&&b.targetItemId===102)?{resolvedBy:"NO_RELEVANT_PAIRING",suggestions:[]}:{resolvedBy:"CONTEXTUAL",mealPeriod:"SNACK",suggestions:[{itemId:102,sourceItemId:101,itemName:"Raita",price:25,source:"FAMILY",sourceFamily:"BIRYANI",targetFamily:"RAITA",reason:"A classic biryani accompaniment"}]}:
      path==="/admin/cost-center"?{ai:{output_estimate_usd:0.096,responses:16,attempts:19,input_tokens:4529,output_tokens:3136,uncertain:0,unpriced:0},aws:{current:{status:"AVAILABLE",totalUsd:2.1136,from:"2026-12-01",services:{"Amazon EC2":2.1136}},previous:{status:"AVAILABLE",totalUsd:1.25,from:"2026-11-01",services:{}}},locations:[{location_id:1,location_name:"Meenakshi Towers",responses:16,attempts:19,uncertain:0,output_estimate_usd:0.096}],operations:[],recentAttempts:[]}:
      path==="/api/operator/location-admin/settlements"?[{id:17,periodFrom:"2026-12-01",periodTo:"2026-12-07",approvedAmount:12500,payoutState:"APPROVED",gatewayCharges:200,refundDeduction:100,collectionAdjustment:50}]:
      path==="/admin/orders/dashboard"?dashboard:
      path==="/admin/orders"?{content:[],totalPages:0,totalElements:0,number:0}:
      path.includes("inventory")?{content:[],totalElements:0}:[];
    await route.fulfill({json,headers});
  });
  return context;
}
async function openSidebar(page,width) {
  await page.goto(origin+"/admin");
  if(width<1024) {
    await page.getByRole("button",{name:"Open admin menu",exact:true}).first().click();
  }
  const nav=page.getByRole("navigation",{name:"Admin navigation",exact:true});
  await nav.waitFor();
  return nav;
}
async function expand(nav,label) {
  const button=nav.getByRole("button",{name:new RegExp(label,"i")}).first();
  if(await button.count() && await button.getAttribute("aria-expanded")==="false") await button.click();
}
try {
  for(const [width,height] of viewports) {
    const context=await fixture(width,height);
    try {
      const page=await context.newPage();
      const costRequests=[];
      page.on("request",request=>{if(new URL(request.url()).pathname==="/admin/cost-center")costRequests.push(request.url());});
      const nav=await openSidebar(page,width);
      await expand(nav,baseline ? "Workspace" : "Administration");
      await expand(nav,"Menu Management");
      await nav.getByRole("link",{name:baseline ? /^Menu Items/ : "Menu Items",exact:!baseline}).waitFor();
      const shell=page.locator(baseline?".admin-sidebar-shell:visible, .bb-compact-admin-sidebar:visible":".bb-compact-admin-sidebar:visible").first();
      await shell.waitFor();
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:out+"/"+width+"x"+height+"-sidebar.png",animations:"disabled"});
      if(baseline) continue;
      assert.equal(await page.locator(".adp-cost-panel").count(),0,"Dashboard must not mount the cost panel");
      assert.equal(costRequests.length,0,"Dashboard must not request cost data");
      await expand(nav,"Finance");
      await expand(nav,"Marketing & growth");
      assert.equal(await nav.getByRole("link",{name:"Cost & Expenses",exact:true}).count(),1,"One dedicated cost sidebar link");
      assert.equal(await nav.getByRole("link",{name:"Recommendations & Upselling",exact:true}).count(),1,"One recommendation workspace link");
      for(const label of ["Recommendation Setup","Cart Rules","Auto Suggestions"]) assert.equal(await nav.getByRole("link",{name:label,exact:true}).count(),0,"Legacy links belong inside workspace");
      assert.equal(await nav.getByRole("link",{name:"Dashboard",exact:true}).count(),1);
      assert.equal(await nav.getByRole("link",{name:"Dashboard",exact:true}).getAttribute("aria-current"),"page");
      assert.equal(await nav.locator('[aria-current="page"]').count(),1,"Exactly one active menu item");
      const search = nav.getByRole("textbox",{name:"Search admin menu"});
      await search.fill("Supplier Management");
      await nav.getByRole("link",{name:"Supplier Management",exact:true}).waitFor();
      assert.equal(await nav.getByRole("link",{name:"Dashboard",exact:true}).count(),0);
      assert.equal(await nav.locator(".bb-nav-section-search").getByText("Business operations",{exact:true}).count(),1,"Search retains section context");
      await search.fill("");
      const menuGroup = nav.getByRole("button",{name:"Menu management",exact:true});
      assert.equal(await menuGroup.getAttribute("aria-expanded"),"true");
      await menuGroup.click();
      assert.equal(await nav.getByRole("link",{name:"Menu Items",exact:true}).count(),0,"Collapsing section hides its pages");
      await menuGroup.click();
      await nav.getByRole("link",{name:"Menu Items",exact:true}).waitFor();
      assert.equal(await nav.getByText(/^[0-9]+ pages?$/).count(),0);
      const dims=await shell.evaluate(el=>{
        const nav=el.querySelector(".bb-admin-nav-scroll"), header=el.querySelector(".bb-admin-header"), footer=el.querySelector(".bb-admin-footer");
        return {width:el.getBoundingClientRect().width,scrollWidth:nav.scrollWidth,clientWidth:nav.clientWidth,header:header.getBoundingClientRect().height,footer:footer.getBoundingClientRect().height,footerBottom:footer.getBoundingClientRect().bottom,windowHeight:window.innerHeight};
      });
      assert(dims.scrollWidth<=dims.clientWidth+1,"Navigation overflows horizontally");
      assert(dims.header<=170 && dims.footer<=100,"Header or footer too tall");
      assert(dims.footerBottom<=dims.windowHeight+1,"Footer outside viewport");
      if(width<1024) {
        assert(dims.width<=320.5 && dims.width<=width-23,"Mobile width");
        const selector=shell.getByRole("button",{name:/Select location, currently/});
        await selector.click();
        await shell.getByRole("button",{name:/Mindspace/}).click();
        await selector.getByText(/Mindspace/).waitFor();
        await selector.click();
        await page.screenshot({path:out+"/"+width+"x"+height+"-locations.png",animations:"disabled"});
        await page.keyboard.press("Escape");
        assert.equal(await selector.getAttribute("aria-expanded"),"false");
      }
      await expand(nav,"Orders & service");
      await nav.getByRole("link",{name:"Kitchen Queue",exact:true}).scrollIntoViewIfNeeded();
      await shell.getByRole("button",{name:"Sign Out",exact:true}).waitFor();
      await page.screenshot({path:out+"/"+width+"x"+height+"-scroll.png",animations:"disabled"});
      if(width<1024) {
        await shell.getByRole("button",{name:"Close admin menu",exact:true}).click();
        await shell.waitFor({state:"hidden"});
      } else {
        await shell.getByRole("button",{name:"Collapse or expand navigation",exact:true}).click();
        await page.waitForTimeout(250);
        await nav.getByRole("link",{name:"Dashboard",exact:true}).waitFor();
        await nav.getByRole("link",{name:"Settings",exact:true}).waitFor();
        await page.screenshot({path:out+"/"+width+"x"+height+"-collapsed.png",animations:"disabled"});
      }
      if(width<1024) await page.getByRole("button",{name:"Open admin menu",exact:true}).first().click();
      await expand(nav,"Finance");
      await nav.getByRole("link",{name:"Cost & Expenses",exact:true}).click();
      await page.waitForURL("**/admin/cost-expenses");
      const costPage=page.getByTestId("cost-expenses-page");
      await costPage.getByRole("heading",{name:"Cost overview",exact:true}).waitFor();
      await costPage.locator(".adp-cost-tile").filter({hasText:"AI image output estimate"}).getByText("$0.096",{exact:true}).waitFor();
      await costPage.locator(".adp-cost-tile").filter({hasText:"Shared AWS infrastructure"}).getByText("$2.1136",{exact:true}).waitFor();
      await costPage.getByLabel("Location",{exact:true}).selectOption("all");
      const periodRequest=page.waitForRequest(req=>{const url=new URL(req.url());return url.pathname==="/admin/cost-center"&&url.searchParams.get("period")==="previous";});
      await costPage.getByLabel("AI usage period").selectOption("previous");
      await periodRequest;
      await costPage.locator(".adp-cost-tile").filter({hasText:"Shared AWS infrastructure"}).getByText("$1.25",{exact:true}).waitFor();
      const locationRequest=page.waitForRequest(req=>{const url=new URL(req.url());return url.pathname==="/admin/cost-center"&&url.searchParams.get("period")==="previous"&&url.searchParams.get("locationId")==="1";});
      await costPage.getByLabel("Location",{exact:true}).selectOption("1");
      await locationRequest;
      assert(await costPage.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Cost page must fit viewport");
      await page.screenshot({path:out+"/"+width+"x"+height+"-cost-expenses.png",animations:"disabled"});
      if(width===390||width===1440){
        if(width<1024) await page.getByRole("button",{name:"Toggle navigation",exact:true}).first().click();
        await expand(nav,"Marketing & growth");
        await nav.getByRole("link",{name:"Recommendations & Upselling",exact:true}).click();
        await page.waitForURL("**/admin/recommendations");
        const workspace=page.getByTestId("recommendations-workspace");
        await workspace.getByRole("heading",{name:"Smart Pairings",exact:true}).waitFor();
        const approve=workspace.getByRole("button",{name:"Approve Chicken Biryani and Raita",exact:true});
        await approve.waitFor();
        const reviewRequest=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/suggestions/501/review"&&req.method()==="POST");
        await approve.click();
        assert.equal((await reviewRequest).postDataJSON().action,"ACCEPT");
        await approve.waitFor({state:"detached"});
        await workspace.getByRole("button",{name:"Test Recommendations",exact:true}).click();
        await workspace.getByRole("heading",{name:"Live basket preview",exact:true}).waitFor();
        await workspace.getByRole("checkbox",{name:/Chicken Biryani/}).check();
        const request=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/recommendations/cart"&&req.method()==="POST");
        await workspace.getByRole("button",{name:"Preview recommendations",exact:true}).click();
        const payload=(await request).postDataJSON();
        assert.deepEqual(payload.itemIds,[101]);
        assert.equal(payload.maxResults,2);
        assert.equal(payload.cartTotal,200);
        await workspace.getByText("A classic biryani accompaniment",{exact:true}).waitFor();
        await workspace.getByText("Current meal context: snack (India time)",{exact:true}).waitFor();
        const blocked=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/recommendation-blocks"&&req.method()==="POST");
        await workspace.getByRole("button",{name:"Block Raita with Chicken Biryani",exact:true}).click();
        assert.deepEqual((await blocked).postDataJSON(),{sourceItemId:101,targetItemId:102});
        await workspace.getByText("Pairing correction saved.",{exact:true}).waitFor();
        await workspace.getByRole("button",{name:"Preview recommendations",exact:true}).click();
        await workspace.getByText("No known or approved compatible pairing.",{exact:true}).waitFor();
        await workspace.getByRole("button",{name:"Smart Pairings",exact:true}).click();
        const restored=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/recommendation-blocks"&&req.method()==="DELETE");
        await workspace.getByRole("button",{name:"Restore Chicken Biryani and Raita",exact:true}).click();
        await restored;
        await workspace.getByText("No explicit pairing blocks.",{exact:true}).waitFor();
        await workspace.getByRole("button",{name:"Test Recommendations",exact:true}).click();
        await workspace.getByRole("button",{name:"Preview recommendations",exact:true}).click();
        await workspace.getByText("A classic biryani accompaniment",{exact:true}).waitFor();
        await workspace.getByRole("button",{name:"Performance",exact:true}).click();
        await workspace.getByText("25.0%",{exact:true}).waitFor();
        await workspace.getByText("25 adds",{exact:true}).waitFor();
        await workspace.getByRole("heading",{name:"Verified purchases",exact:true}).waitFor();
        await workspace.getByText("12",{exact:true}).waitFor();
        await workspace.getByText(/Verified units: 14/).waitFor();
        await workspace.getByText("Advanced settings",{exact:true}).click();
        await workspace.getByText("Customize food-family relationships",{exact:true}).click();
        await workspace.getByLabel("When cart contains",{exact:true}).selectOption("BIRYANI");
        await workspace.getByLabel("Recommend this family",{exact:true}).selectOption("RAITA");
        await workspace.getByLabel("Relationship preference",{exact:true}).selectOption("BLOCK");
        const relationSave=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/family-relationships"&&req.method()==="PUT");
        await workspace.getByRole("button",{name:"Save family relationship",exact:true}).click();
        assert.deepEqual((await relationSave).postDataJSON(),{from:"BIRYANI",to:"RAITA",decision:"BLOCK"});
        await workspace.getByRole("button",{name:/Biryani.*Raita.*Blocked/}).waitFor();
        await workspace.getByLabel("Relationship preference",{exact:true}).selectOption("AUTOMATIC");
        await workspace.getByRole("button",{name:"Save family relationship",exact:true}).click();
        await workspace.getByText("No custom family relationships. Automatic defaults apply.",{exact:true}).waitFor();
        await workspace.getByText("Customize food-family relationships",{exact:true}).click();
        await workspace.getByText("Correct product food family",{exact:true}).click();
        await workspace.getByLabel("Product",{exact:true}).selectOption("103");
        await workspace.getByLabel("Food family",{exact:true}).selectOption("BIRYANI");
        const familySave=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/product-families/103"&&req.method()==="PUT");
        await workspace.getByRole("button",{name:"Save food family",exact:true}).click();
        assert.deepEqual((await familySave).postDataJSON(),{family:"BIRYANI"});
        await workspace.getByText("Automatic: Unrecognized · Current: Biryani",{exact:true}).waitFor();
        await workspace.getByLabel("Food family",{exact:true}).selectOption("AUTO");
        await workspace.getByRole("button",{name:"Save food family",exact:true}).click();
        await workspace.getByText("Automatic: Unrecognized · Current: Unrecognized",{exact:true}).waitFor();
        await workspace.getByText("Correct product food family",{exact:true}).click();
        await workspace.getByRole("link",{name:/Manual pairing overrides/}).waitFor();
        const master=workspace.getByRole("switch",{name:"Enable recommendation engine"});
        await master.waitFor();
        assert.equal(await master.getAttribute("aria-checked"),"true");
        const saveRequest=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/admin/growth/recommendation-policy/enabled"&&req.method()==="PATCH");
        await master.click();
        const saved=await saveRequest;
        assert.equal(saved.postDataJSON().enabled,false);
        assert(new URL(saved.url()).searchParams.get("locationId"),"Master flag must include location");
        await workspace.getByText("Recommendation engine setting saved.",{exact:true}).waitFor();
        assert.equal(await master.getAttribute("aria-checked"),"false");
        await workspace.getByRole("radio",{name:/^Gentle/}).check();
        await workspace.getByRole("button",{name:"Save recommendation mode",exact:true}).click();
        await workspace.getByText("Recommendation mode saved for this location.",{exact:true}).waitFor();
        assert.equal(await master.getAttribute("aria-checked"),"false");
        await workspace.getByRole("button",{name:"Test Recommendations",exact:true}).click();
        await workspace.getByRole("button",{name:"Preview recommendations",exact:true}).click();
        await workspace.getByText("Recommendations are off for this location.",{exact:true}).waitFor();
        await page.reload();
        await workspace.getByRole("region",{name:"Current recommendation mode"}).getByText("Off",{exact:true}).waitFor();
        await workspace.getByText("Preferred mode: Gentle",{exact:true}).waitFor();
        await workspace.getByRole("switch",{name:"Enable recommendation engine"}).click();
        await workspace.getByText("Recommendation engine setting saved.",{exact:true}).waitFor();
        assert.equal(await workspace.getByRole("switch",{name:"Enable recommendation engine"}).getAttribute("aria-checked"),"true");
        await workspace.getByText("Preferred mode: Gentle",{exact:true}).waitFor();
        assert(await workspace.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Recommendation workspace must fit viewport");
        await page.screenshot({path:out+"/"+width+"x"+height+"-recommendations.png",animations:"disabled"});
      }
      console.log("Sidebar and dedicated cost page passed: "+width+"x"+height);
    } finally { await context.close(); }
  }
  if(!baseline) {
    for(const [width,height] of [[320,720],[390,844],[1440,900]]) {
      const context=await fixture(width,height);
      try{
        const page=await context.newPage();
        await page.goto(origin+"/admin/operators");
        const workspace=page.getByTestId("operator-workspace");
        await workspace.getByRole("heading",{name:"No operators yet"}).waitFor();
        const tabs=workspace.getByRole("navigation",{name:"Operator management sections"});
        assert.equal(await page.getByTestId("operator-workspace").getByText("Sales, without GST").count(),0);
        assert.equal(await page.getByRole("dialog").count(),0);
        assert(await workspace.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Operator workspace overflows");
        await page.screenshot({path:out+"/"+width+"x"+height+"-operators-overview.png",animations:"disabled"});
        await workspace.getByRole("button",{name:"Invite operator",exact:true}).first().click();
        const invite=page.getByRole("dialog",{name:"Invite operator"});
        await invite.waitFor();
        await invite.getByRole("radio",{name:/Meenakshi Towers/}).check();
        await invite.getByLabel("Business name").fill("Sample Food Services");
        await invite.getByLabel("Contact person").fill("Sample Contact");
        await invite.getByLabel("Email address").fill("fixture@example.invalid");
        await invite.getByLabel("WhatsApp number").fill("9876543210");
        assert(await invite.evaluate(el=>el.getBoundingClientRect().width<=window.innerWidth && el.scrollWidth<=el.clientWidth+1),"Invitation dialog overflows");
        await page.screenshot({path:out+"/"+width+"x"+height+"-operators-invite.png",animations:"disabled"});
        await invite.getByRole("button",{name:"Send invitation"}).click();
        await workspace.getByText("Sample Food Services",{exact:true}).waitFor();
        await page.getByText("Emailed to fixture@example.invalid").waitFor();
        await workspace.getByRole("button",{name:"Copy link",exact:true}).waitFor();
        assert.equal(await workspace.locator("a[href^=\"mailto:\"]").count(),0);
        await tabs.getByRole("button",{name:"Food courts",exact:true}).click();
        await workspace.getByRole("button",{name:/^Meenakshi Towers/}).click();
        const location=page.getByRole("dialog",{name:"Meenakshi Towers"});
        await location.waitFor();await location.getByRole("button",{name:"Bro & Bro",exact:true}).click();await location.getByText("keep the profit").waitFor();
        await location.getByRole("button",{name:"Close",exact:true}).click();
        await tabs.getByRole("button",{name:"Money",exact:true}).click();
        await workspace.getByRole("button",{name:"Settlements",exact:true}).click();
        await workspace.getByRole("heading",{name:"No settlements yet"}).waitFor();
        assert.equal(await workspace.getByRole("button",{name:"New settlement"}).count(),0,"No draft creation without an operator");
        await workspace.getByRole("button",{name:"Refunds",exact:true}).click();
        await workspace.getByRole("heading",{name:"No refunds to check"}).waitFor();
        await tabs.getByRole("button",{name:"Operators",exact:true}).click();
        await workspace.getByRole("button",{name:"Add an operator by hand"}).click();
        const register=page.getByRole("dialog",{name:"Add an operator by hand"});
        await register.getByLabel("Legal business name").fill("Sample Operator");
        await register.getByRole("button",{name:"Add operator",exact:true}).click();
        await workspace.getByRole("button",{name:/Sample Operator/}).click();
        await workspace.getByRole("heading",{name:"Who can sign in"}).waitFor();
        await workspace.getByRole("button",{name:"Add account"}).click();
        const account=page.getByRole("dialog",{name:"Add account"});
        await account.getByLabel("Temporary password").waitFor();
        await account.getByRole("button",{name:"Close",exact:true}).click();
        await workspace.getByRole("button",{name:"Settlements",exact:true}).click();
        await workspace.getByRole("button",{name:"Show all operators"}).waitFor();
        await workspace.getByRole("button",{name:"New settlement"}).click();
        const draft=page.getByRole("dialog",{name:"New settlement"});
        await draft.getByLabel("Reconciliation reference").waitFor();
        assert(await draft.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Settlement dialog overflows");
        await page.screenshot({path:out+"/"+width+"x"+height+"-operators-settlement.png",animations:"disabled"});
        console.log("Operator workspace passed: "+width+"x"+height);
      }finally{await context.close();}
    }
  }
  if(!baseline) {
    // Exercise the real rendered MRP studio, including visible primary actions and approval.
    for (const width of [320,390,1440]) {
      const context=await fixture(width,844);
      try {
        const page=await context.newPage();
        await page.goto(origin+"/admin/mrp-categories");
        const biscuits=page.getByTestId("mrp-category-61").getByRole("button");
        await biscuits.getByText("No picture",{exact:true}).waitFor();
        const checkButton=async button=>{
          await page.mouse.move(0,0);
          const style=await button.evaluate(el=>{const css=getComputedStyle(el);return {bg:css.backgroundColor,color:css.color,height:el.offsetHeight};});
          assert.equal(style.bg,"rgb(217, 15, 53)","Primary action must have a visible red background");
          assert.equal(style.color,"rgb(255, 255, 255)","Primary action must have readable white text");
          assert(style.height>=44,"Primary action must be a touch target");
        };
        const sheet=page.getByRole("dialog");
        const add=page.getByRole("button",{name:"Add category",exact:true});
        await checkButton(add);
        await add.click();
        await sheet.getByLabel("Name").fill("Fixture category");
        await checkButton(sheet.getByRole("button",{name:"Add category",exact:true}));
        await sheet.getByRole("button",{name:"Close"}).click();
        await sheet.waitFor({state:"hidden"});
        await biscuits.click();
        const action=sheet.getByRole("button",{name:"Make a picture with AI",exact:true});
        await action.waitFor();
        await checkButton(action);
        await action.click();
        const generate=sheet.getByRole("button",{name:"Make the picture",exact:true});
        await checkButton(generate);
        await generate.click();
        await sheet.getByAltText("Made with AI").waitFor();
        const publish=sheet.getByRole("button",{name:"Use this picture",exact:true});
        await checkButton(publish);
        await publish.click();
        await sheet.getByRole("button",{name:"Make a new one with AI",exact:true}).waitFor();
        assert(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"MRP category sheet overflows");
        await page.screenshot({path:out+"/"+width+"-mrp-category-artwork.png",animations:"disabled"});
      } finally {await context.close();}
    }
    // Non-super-admin cannot select aggregate scope. Route has existing permission checks.
    const context=await fixture(412,915,"ADMIN");
    try {
      const page=await context.newPage();
      const scopedRequests=[];
      page.on("request",req=>{const url=new URL(req.url());if(url.pathname==="/admin/orders/dashboard"||url.pathname.startsWith("/api/v1/analytics/sales/")||url.pathname==="/api/operator/location-admin/settlements")scopedRequests.push(url.searchParams.get("locationId"));});
      await Promise.all([page.waitForRequest(req=>new URL(req.url()).pathname==="/admin/orders/dashboard"),page.goto(origin+"/admin/menu")]);
      await page.getByRole("button",{name:"Toggle navigation",exact:true}).first().click();
      const shell=page.locator(".bb-compact-admin-sidebar:visible").first();
      await shell.getByRole("button",{name:/Select location, currently/}).click();
      assert.equal(await shell.getByRole("button",{name:"All Locations",exact:true}).count(),0);
      await shell.getByRole("button",{name:/Select location, currently/}).click();
      assert.equal(await shell.getByRole("link",{name:"Dashboard",exact:true}).count(),1);
      await shell.getByRole("link",{name:"Dashboard",exact:true}).click();
      await page.locator(".adp-workspace").waitFor();
      await page.getByTestId("operator-settlement-panel").getByText("Statement #17",{exact:true}).waitFor();
      assert(scopedRequests.length>0&&scopedRequests.every(id=>id==="1"),"Location admin dashboard requests must be scoped");
      await page.getByRole("button",{name:"Open admin menu",exact:true}).first().click();
      await shell.waitFor();
      await expand(shell,"Finance");
      assert.equal(await shell.getByRole("link",{name:"Cost & Expenses",exact:true}).count(),0);
      let unauthorizedCalls=0;
      page.on("request",req=>{if(new URL(req.url()).pathname==="/admin/cost-center")unauthorizedCalls++;});
      await page.goto(origin+"/admin/cost-expenses");
      await page.waitForURL(url=>!url.pathname.startsWith("/admin/cost-expenses"));
      assert.equal(await page.getByTestId("cost-expenses-page").count(),0);
      assert.equal(unauthorizedCalls,0,"Unauthorized user must not request cost data");
      for(const [route,testid] of [["location-expenses","location-expense-ledger"],["location-staff","location-staff-workspace"],["stock-management","stock-management-workspace"],["staff-attendance","staff-attendance-workspace"],["ingredients","ingredient-workspace"],["financial-review","operator-financial-review"]]){
        await page.goto(origin+"/admin/"+route);
        const workspace=page.getByTestId(testid);await workspace.waitFor();
        assert(await workspace.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Workspace overflow: "+route);
        if(route==="ingredients"){
          await workspace.getByRole("button",{name:/Rice/}).waitFor();
          await workspace.getByRole("button",{name:"Order consumption",exact:true}).click();
          await workspace.getByRole("button",{name:"Review",exact:true}).click();
          await workspace.getByText("0.25 KG · available 10",{exact:true}).waitFor();
        }
        if(route==="financial-review"){
          await workspace.getByText("Net settled sales",{exact:true}).waitFor();
          await workspace.getByRole("button",{name:"Payroll review",exact:true}).click();
          await workspace.getByLabel("Staff",{exact:true}).selectOption("12");
          await workspace.getByRole("button",{name:"Prefill from policy",exact:true}).click();
          assert.equal(await workspace.getByLabel("Reviewed base salary",{exact:true}).inputValue(),"500");
        }
        await page.screenshot({path:out+"/412x915-"+route+".png",animations:"disabled"});
      }
      console.log("Admin role-scoped navigation and location check passed");
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
