import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const origin=process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out=process.env.SCREENSHOT_DIR;
assert(out);
await mkdir(out,{recursive:true});
const location={id:1,name:"Meenakshi Towers",active:true,selectedByUser:true};
const categories=[{id:1,name:"Biscuits"},{id:2,name:"Packaged Drinks"},{id:3,name:"Breakfast Specials"},{id:4,name:"Lunch Meals"},{id:5,name:"Evening Snacks"},{id:6,name:"Snacks"}];
const names=[["Oreo Vanilla Creme 120g"],["Coca-Cola Can 300ml","Lemon Soda"],["Healthy Oat Meal","Oats Banana Smoothie","Peanut Butter Toast","Puri"],["Combo Meal","Chapathi Combo","Mini Thali","Full Meals"],["Palak Pakoda","Mirchi Bajji","Paanipuri"],Array.from({length:14},(_,i)=>i===0?"Protein Bhara Kebab with a particularly long product name (4pcs)":"Snack "+(i+1))];
const preparedMenu=categories.flatMap((category,i)=>names[i].map((name,j)=>({id:i*10+j+1,name,category,price:40+j*10,available:true,isVeg:!(i===3&&j===0),locationId:1,...(i>=2&&j<3?{imageUrl:origin+"/layout-fixture-"+["large","tall","broken"][j]+".svg"}:{})})));
const retailOnlyCategory={id:77,name:"Retail-only snacks"};
const menu=[...preparedMenu,{id:700,name:"Retail-only packet",category:retailOnlyCategory,productType:"RETAIL_PRODUCT",price:40,available:true,isVeg:true},{id:701,name:"Packaged shared-category biscuit",category:categories[0],productType:"RETAIL_PRODUCT",price:40,available:true,isVeg:true}];
// Representative fixtures cover every populated mockup section, without
// introducing any fake production event, promotion or product record.
const fixedCombos=[
 {id:901,comboName:"Paneer lunch deal",comboPrice:99,originalPrice:120,savingsPercentage:17,availabilityStatus:"AVAILABLE",comboType:"VEG",thumbnailUrl:origin+"/layout-fixture-large.svg",locationId:1,sellableMenuItemId:31,itemNames:["1 × Healthy Oat Meal","1 × Lemon Soda"],items:[{menuItemId:21,name:"Healthy Oat Meal",quantity:1},{menuItemId:12,name:"Lemon Soda",quantity:1}]},
 {id:902,comboName:"Chicken meal deal",comboPrice:129,originalPrice:160,availabilityStatus:"AVAILABLE",comboType:"NON_VEG",locationId:1,sellableMenuItemId:32,itemNames:["Chicken meal","Drink"],items:[]},
 {id:903,comboName:"Unavailable legacy deal",comboPrice:49,originalPrice:90,availabilityStatus:"UNAVAILABLE",comboType:"VEG",locationId:1,sellableMenuItemId:null,itemNames:[],items:[]}
];
const retail=["Chips & Munchies","Cold Drinks","Biscuits & Cookies","Chocolates","Instant Food"].map((categoryName,i)=>({id:900+i,categoryName,name:categoryName,price:40,available:true,imageUrl:origin+"/category-icons/"+["snacks","beverage","bakery","dessert","noodles"][i]+".svg"}));
// AI motion artwork as the API publishes it: transparent layers + a product-derived palette.
const motionLayer=(name,width,height)=>({url:origin+"/layout-fixture-motion-"+name+".svg",width,height});
const coldDrinksMotion={version:1,palette:{light:"#dff4fb",base:"#8fd3ea",deep:"#185d74",accent:"#1fa5d1",glow:"#7fd0e6"},
 hero:motionLayer("hero",120,220),companions:[motionLayer("left",110,150),motionLayer("right",100,160)],
 pieces:[motionLayer("piece",60,60),motionLayer("piece",54,50),motionLayer("piece",48,46),motionLayer("piece",40,40)]};
const eventPhotos=[{id:1,sourceType:"ADMIN_CURATED",caption:"Caption",eventLabel:"Client Nane",imageUrl:origin+"/layout-fixture-event.svg"},{id:2,sourceType:"ADMIN_CURATED",caption:"Team celebration",imageUrl:origin+"/layout-fixture-event.svg"},{id:3,sourceType:"ADMIN_CURATED",caption:"Food court gathering",imageUrl:origin+"/layout-fixture-event.svg"}];
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,360,390,412,768,1440]) {
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,hasTouch:width<1024,reducedMotion:"reduce",locale:"en-IN",serviceWorkers:"block"});
  try {
   await context.addInitScript(loc=>localStorage.setItem("active-location",JSON.stringify(loc)),location);
   let preorderPayload=null;
   await context.route("https://api.broandbro.in/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, OPTIONS"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(path==="/orders/pre-order" && route.request().method()==="POST") {
      preorderPayload=route.request().postDataJSON();
      return route.fulfill({status:201,json:{orderId:999,orderNumber:"TEST-ONLY",payment:{key:"rzp_test_mock",rzpOrderId:"order_mock"}},headers});
    }
    if(path==="/orders/pre-order/schedule"){const now=new Date();const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);const get=k=>Number(parts.find(p=>p.type===k).value);const base=new Date(Date.UTC(get("year"),get("month")-1,get("day")));const day=n=>new Date(+base+n*86400000).toISOString().slice(0,10);let offset=1;while([0,6].includes(new Date(day(offset)+"T00:00:00Z").getUTCDay()))offset++;const first=day(offset),date=new URL(route.request().url()).searchParams.get("date")||first;return route.fulfill({json:{rules:{enabled:true,leadDays:1,capacity:0,cutoff:"18:00",weekends:false},earliestDate:first,maxDate:day(7),date,periods:[{id:"breakfast",name:"Breakfast"},{id:"lunch",name:"Lunch"},{id:"dinner",name:"Dinner"}],slots:[{time:"08:00",remaining:1,available:true,period:"breakfast"},{time:"12:00",remaining:1,available:true,period:"lunch"},{time:"12:30",remaining:1,available:true,period:"lunch"},{time:"13:00",remaining:1,available:true,period:"lunch"},{time:"18:00",remaining:1,available:true,period:"dinner"}]},headers});}
    const data=path==="/api/payment/config"?{razorpayEnabled:true,walletEnabled:false,payAtStallEnabled:false}:path==="/api/combos"?fixedCombos:path==="/api/cart/suggestions"?{suggestions:[{itemId:12,itemName:"Lemon Soda",price:10,reason:"Pairs with your order",source:"MANUAL",sourceItemId:1,isVeg:true}]}:path==="/api/locations/public"?[location]:path==="/api/locations/public/search"?{content:[location],totalElements:1,page:0,hasNext:false}:path==="/menu"?menu:path==="/categories"?[...categories,retailOnlyCategory]:path==="/api/mrp-product/products"?((width===320||width===390)?retail.slice(0,2):retail):path==="/orders/pre-order/items"?(new URL(route.request().url()).searchParams.get("locationId")==="1"?[{...menu[0],id:501,name:"Test Pre-Order Meal",price:120,preorderMealPeriods:["lunch"],orderingAvailability:"BOTH",tag:{name:"Regular"}}]:[]):path==="/api/home/campaigns"?{hero:[{id:1,type:"HERO",title:"BroBro Combos",targetType:"COMBO",targetId:"combos",animationPreset:width===412?"PREMIUM_REVEAL":"NONE"},{id:2,type:"HERO",title:"Party & Team Orders",targetType:"PARTY_ORDER",animationPreset:"PREMIUM_REVEAL"},{id:3,type:"HERO",title:"Build Your Own Combo",targetType:"COMBO",targetId:"byoc",animationPreset:"DYNAMIC"},{id:4,type:"HERO",title:"Old promotion",targetType:"CATEGORY",targetId:"Lunch%20Meals",animationPreset:"NONE"}],discovery:[],promotions:[{id:5,type:"PROMOTION",title:"Explore offers",subtitle:"Campaign preview",imageUrl:origin+"/layout-fixture-campaign.svg",animationPreset:"NONE"}]}:path==="/categories/product-images"?[{name:"Cold Drinks",imageUrl:null,videoKey:null,motionArtwork:coldDrinksMotion}]:path==="/api/hall-of-happiness/config"?{enabled:true}:path==="/api/hall-of-happiness"?{content:(width===320||width===390)?eventPhotos.slice(0,1):eventPhotos}:[];
    return route.fulfill({json:data,headers});
   });
   await context.route("**/layout-fixture-*.svg", route=>{
    const url=route.request().url();
    if(url.endsWith("broken.svg"))return route.fulfill({status:404,body:""});
    if(url.includes("layout-fixture-motion-")){
      const shape=url.endsWith("hero.svg")?'<rect x="8" y="6" width="104" height="208" rx="26" fill="#1c8fc0"/><rect x="22" y="60" width="76" height="70" rx="10" fill="#fff"/>'
        :url.endsWith("left.svg")?'<rect x="10" y="8" width="90" height="134" rx="18" fill="#f0a020"/>'
        :url.endsWith("right.svg")?'<ellipse cx="50" cy="80" rx="42" ry="74" fill="#3cb46e"/>'
        :'<rect x="8" y="8" width="44" height="44" rx="10" fill="#d8f3ff" stroke="#9fd8ee" stroke-width="4"/>';
      const size=url.endsWith("hero.svg")?[120,220]:url.endsWith("left.svg")?[110,150]:url.endsWith("right.svg")?[100,160]:[60,60];
      return route.fulfill({contentType:"image/svg+xml",headers:{"access-control-allow-origin":"*"},body:`<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="0 0 ${size[0]} ${size[1]}">${shape}</svg>`});
    }
    const tall=url.endsWith("tall.svg");
    if(url.endsWith("campaign.svg")||url.endsWith("event.svg"))return route.fulfill({contentType:"image/svg+xml",body:`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="540" viewBox="0 0 900 540"><rect width="900" height="540" fill="#edcead"/><circle cx="470" cy="280" r="220" fill="#fff7e7"/><circle cx="470" cy="280" r="190" fill="#9b6337"/><circle cx="390" cy="230" r="60" fill="#e5ad3a"/><circle cx="560" cy="330" r="70" fill="#af351b"/><circle cx="530" cy="180" r="42" fill="#6b923b"/></svg>`});
    return route.fulfill({contentType:"image/svg+xml",body:`<svg xmlns="http://www.w3.org/2000/svg" width="${tall?700:4000}" height="${tall?4000:2400}"><rect width="100%" height="100%" fill="#deb887"/></svg>`});
   });
   const page=await context.newPage();
   page.on("pageerror",err=>console.error("Browser page error:",err.message));
   await page.addInitScript(()=>{window.Razorpay=class {constructor(options){window.__mockPreorderPayment=options.order_id;} on(){} open(){window.__mockPreorderOpened=true;} };});
   await page.goto(origin+"/");
   assert.equal(new URL(page.url()).pathname,"/","Guest entry must remain on menu");
   const home=page.locator(".customer-home-compact");
   await home.getByRole("heading",{name:"Snacks & More",exact:true}).waitFor();
   assert.equal(await home.locator(".category-strip").getByRole("link",{name:"Retail-only snacks",exact:true}).count(),0);
   assert.equal(await home.getByText("Retail-only packet",{exact:true}).count(),0);
   assert.equal(await home.getByText("Packaged shared-category biscuit",{exact:true}).count(),0);
   await home.waitFor();
   const single=home.locator("section[id='Biscuits'] .customer-menu-rail article");
   await single.waitFor();
   assert.equal(await single.locator(".bb-live-fallback").getAttribute("data-food-kind"),"bakery","Missing photo retains its semantic family without inventing a product image");
   assert.equal(await home.locator(".bb-live-intro").count(),1,"Time-aware discovery is visible");
   assert.match(await home.getAttribute("data-meal-period"),/^(breakfast|lunch|snacks|evening)$/);
   const singleReference=await single.boundingBox();
   const reference=await home.locator("section[id='Packaged%20Drinks'] article").first().boundingBox();
   assert(singleReference && singleReference.width>=Math.min(280,width-26) && singleReference.height===84,"Single item must occupy a compact horizontal row");
   assert(reference && reference.width>=115 && reference.width<=169 && reference.height>=153 && reference.height<=187,"Multi-item cards retain standard dimensions");
   assert.equal(await single.locator(".bb-live-fallback").getAttribute("data-artwork"),"unavailable");
   assert.equal(await single.getByText("Illustration",{exact:true}).count(),0);
   assert.equal(await single.locator(".bb-premium-art-neutral .sr-only").textContent(),"Photo unavailable");
   assert.equal(await home.locator("section[id='Biscuits']").locator(".bb-home-category-explore").count(),0,"Single-product category has no redundant Explore link");
   const breakfast=home.locator("section[id='Breakfast%20Specials']");
   const lunch=home.locator("section[id='Lunch%20Meals']");
   await breakfast.getByRole("heading",{name:"Breakfast Favourites",exact:true}).waitFor();
   await lunch.getByRole("heading",{name:"The Lunch Table",exact:true}).waitFor();
   assert.equal(await breakfast.getByRole("link",{name:"Explore Breakfast Favourites"}).getAttribute("href"),"/categories/3","Editorial title must retain the original category ID");
   assert.equal(await home.locator(".bb-menu-count").count(),0,"Category headers do not repeat item counts");
   for (const header of await home.locator(".bb-home-category-header").all()) {
     assert(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Category heading must fit at "+width+"px");
   }
   if(width===390){await breakfast.scrollIntoViewIfNeeded();await page.screenshot({path:out+"/390-premium-categories.png",animations:"disabled"});}
   for (const {name:category} of categories) {
    const rail=home.locator("section[id='"+encodeURIComponent(category)+"'] .customer-menu-rail");
    await rail.waitFor();
    await rail.scrollIntoViewIfNeeded();
    const cards=rail.locator("article");
    assert.equal(await cards.count(),names[categories.findIndex(c=>c.name===category)].length);
    const hasImages=categories.findIndex(c=>c.name===category)>=2;
    if(hasImages){
      await cards.first().locator("img").evaluate(img=>img.decode());
      await cards.nth(1).locator("img").evaluate(img=>img.decode());
    }
    const geometry=await rail.evaluate(el=>({
      width:el.clientWidth, scrollWidth:el.scrollWidth,
      cards:[...el.querySelectorAll("article")].map(card=>{
        const c=card.getBoundingClientRect(), m=card.querySelector(":scope > button").getBoundingClientRect();
        const action=card.querySelector("button[aria-label='Add to cart']").getBoundingClientRect();
        const img=card.querySelector("img");
        const price=card.querySelector(".customer-menu-card-body > div:last-child > span:first-child").getBoundingClientRect();
        return {w:c.width,h:c.height,mw:m.width,mh:m.height,inlinePrice:price.right<=action.left+1&&Math.abs((price.top+price.bottom)/2-(action.top+action.bottom)/2)<3,inside:action.left>=c.left-1&&action.right<=c.right+1&&action.bottom<=c.bottom+1&&action.top>=c.top,photo:img?{w:img.getBoundingClientRect().width,h:img.getBoundingClientRect().height,natural:img.naturalWidth}:null};
      })
    }));
    const expectedContentWidth=geometry.cards.length*(geometry.cards.length===1?singleReference.width:reference.width)+(geometry.cards.length-1)*8;
    if(expectedContentWidth>geometry.width+1)assert(geometry.scrollWidth>geometry.width,category+" must remain horizontally scrollable");
    else assert(geometry.scrollWidth<=geometry.width+1,category+" must fit without stretching");
    const first=geometry.cards[0];
    if(hasImages)assert(first.photo?.natural>=4000,"large image fixture must actually load");
    for(const card of geometry.cards){
      const expected=geometry.cards.length===1?singleReference:reference;
      assert(Math.abs(card.w-expected.width)<1&&Math.abs(card.h-expected.height)<1,category+" correct layout dimensions: "+JSON.stringify(card));
      assert(Math.abs(card.w-first.w)<1&&Math.abs(card.h-first.h)<1,category+" uniform dimensions");
      assert(card.mh<=116&&card.mw<=card.w&&card.inside&&card.inlinePrice,category+" thumbnail and inline price/Add must fit: "+JSON.stringify(card));
      if(card.photo)assert(card.photo.w<=card.mw+1&&card.photo.h<=card.mh+1,category+" photo contained");
    }
    await rail.evaluate(el=>el.scrollLeft=el.scrollWidth);
    await rail.evaluate(el=>el.scrollLeft=0);
    await page.screenshot({path:out+"/"+width+"-"+category.replaceAll(" ","-")+".png",animations:"disabled"});
   }
   await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
   const header=home.getByTestId("storefront-header");
   assert.equal(await home.getByTestId("preorder-entry").count(),0,"Duplicate pre-order shortcut must be absent");
   const search=header.getByRole("searchbox",{name:"Search menu"});
   await search.waitFor();
   assert.equal(await home.getByRole("region",{name:"Sign in to place your order"}).count(),0,"Duplicate guest sign-in card must be absent");
   const hero=home.locator(".customer-home-hero:visible");
   const headerRect=await header.boundingBox(), heroRect=await hero.boundingBox();
   assert(headerRect&&heroRect,"Header and campaign visible");
   const brand=header.locator(".bb-store-brand");
   if(width<1024){
     assert.equal(await brand.isVisible(),false,"Selected mobile food court does not repeat the app brand lockup");
     const locationButton=header.locator(".bb-store-location button");
     const [locationBounds,searchBounds]=await Promise.all([locationButton.boundingBox(),search.boundingBox()]);
     assert(locationBounds&&searchBounds&&locationBounds.height>=44&&locationBounds.y+locationBounds.height<=searchBounds.y+1,"Location remains accessible above search");
     const chevronGeometry=await locationButton.evaluate(button=>{
       const name=button.querySelector(":scope > span > span:last-child");
       const chevron=button.querySelector(":scope > svg:last-child");
       const label=name.getBoundingClientRect(),arrow=chevron.getBoundingClientRect(),target=button.getBoundingClientRect();
       return {gap:arrow.left-label.right,offset:Math.abs((arrow.top+arrow.bottom-label.top-label.bottom)/2),contained:arrow.right<=target.right&&label.left>=target.left,tapHeight:target.height};
     });
     assert(chevronGeometry.gap>=0&&chevronGeometry.gap<=10&&chevronGeometry.offset<=4&&chevronGeometry.contained&&chevronGeometry.tapHeight>=44,"Chevron stays adjacent to the food court name, with a full-height touch target: "+JSON.stringify(chevronGeometry));
     await locationButton.click();
     const locationDialog=page.getByRole("dialog");
     await locationDialog.getByRole("heading",{name:"Select location"}).waitFor();
     await locationDialog.getByRole("button",{name:location.name,exact:true}).click();
     await locationDialog.waitFor({state:"hidden"});
     const wallet=header.getByRole("link",{name:"Open wallet"});
     if(await wallet.isVisible()){
       const walletBounds=await wallet.boundingBox();
       assert(walletBounds&&Math.abs(walletBounds.y-locationBounds.y)<=2&&walletBounds.x>=locationBounds.x+locationBounds.width-1,"Wallet shares location row without overlap");
     }
   }else{
     assert.equal(await brand.isVisible(),true,"Desktop identity is retained");
   }
   if(width<1024){
     assert.equal(await hero.getByRole("searchbox",{name:"Search menu"}).count(),1,"Header controls belong to the campaign canvas");
     const shared=await hero.evaluate(el=>{
       const header=el.querySelector(".bb-store-header"),slide=el.querySelector('[data-campaign-active="true"]');
       const h=header.getBoundingClientRect(),s=slide.getBoundingClientRect(),p=el.getBoundingClientRect();
       return {transparent:getComputedStyle(header).backgroundColor==="rgba(0, 0, 0, 0)",headerTop:h.top,slideTop:s.top,heroTop:p.top,slideBottom:s.bottom,heroBottom:p.bottom,headerBottom:h.bottom,artTop:(slide.querySelector(".bb-motion-background")||slide).getBoundingClientRect().top};
     });
     assert(shared.transparent&&Math.abs(shared.headerTop-shared.heroTop)<=2&&Math.abs(shared.slideTop-shared.heroTop)<=2&&Math.abs(shared.artTop-shared.heroTop)<=2&&Math.abs(shared.slideBottom-shared.heroBottom)<=2,"Single full-height artwork plane behind the transparent header: "+JSON.stringify(shared));
   }else{
     assert.equal(await hero.getByRole("searchbox").count(),0,"Desktop keeps separate navigation");
     assert(headerRect.y+headerRect.height<=heroRect.y+1,"Desktop header above campaign");
   }
   assert.equal(await hero.locator("[data-motion-scene]").count(),3,"Exactly the three launch campaigns");
   assert.equal(await hero.locator(".bb-motion-calendar,.bb-motion-ticket,.bb-motion-ribbon").count(),0,"No redundant floating sticker labels");
   assert.equal(await hero.getByRole("button",{name:"Start Building",exact:true}).count(),0,"No BYOC hero");
   assert.deepEqual(await hero.locator("[data-scene-layout]").evaluateAll(nodes=>nodes.map(n=>n.dataset.sceneLayout)),["calendar-serve","menu-board","celebration-table"],"Distinct campaign compositions");
   assert.equal(await hero.locator(".bb-preorder-copy").count(),1);
   assert.equal(await hero.locator(".bb-combo-copy").count(),1);
   assert.equal(await hero.locator(".bb-party-marquee").count(),1);
   assert.equal(await hero.locator(".bb-motion-ring,.bb-motion-rays").count(),0,"No generic repeated backdrop");

   // Reproduce every real screenshot campaign. Range geometry catches clipped
   // glyphs and line boxes that bounding-box-only checks previously missed.
   for(const n of [1,2,3]){
     await hero.getByRole("button",{name:"Show campaign "+n,exact:true}).click();
     await page.waitForFunction(n=>document.querySelector(".customer-home-hero .hero-campaign-dot[aria-label='Show campaign "+n+"']")?.getAttribute("aria-current")==="true",n);
     await page.waitForFunction(()=>document.fonts.status==="loaded");
     assert.equal(await hero.locator('[data-campaign-active="true"]').getAttribute("data-motion-scene"),["preorder","combo","party"][n-1]);
     const layout=await hero.locator('[data-campaign-active="true"]').evaluate(el=>{
       const panel=el.getBoundingClientRect(), content=el.querySelector(".campaign-content").getBoundingClientRect();
       const children=[...el.querySelector(".campaign-content").children].map(node=>{
         const box=node.getBoundingClientRect(), range=document.createRange();range.selectNodeContents(node);
         const ink=range.getBoundingClientRect();
         return {name:node.className,top:box.top,bottom:box.bottom,left:box.left,right:box.right,inkTop:ink.top,inkBottom:ink.bottom,inkRight:ink.right,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight};
       });
       return {top:panel.top,bottom:panel.bottom,right:panel.right,left:panel.left,contentTop:content.top,contentBottom:content.bottom,children};
     });
     for(let i=0;i<layout.children.length;i++){
       const x=layout.children[i];
       assert(x.top>=Math.max(layout.top-1,width<1024?headerRect.y+headerRect.height-1:layout.top-1)&&x.bottom<=layout.bottom-16&&x.left>=layout.left-1&&x.right<=layout.right+1,"Campaign copy outside safe region: "+JSON.stringify(layout));
       if(i>0)assert(x.top>=layout.children[i-1].bottom-1,"Campaign lines overlap: "+JSON.stringify(layout));
       if(/campaign-title|campaign-subtitle/.test(x.name))assert(x.inkBottom<=x.bottom+2&&x.inkTop>=x.top-2&&x.scrollHeight<=x.clientHeight+2,"Campaign text clipped: "+JSON.stringify(layout));
     }
     if(width>=1024){
       const art=await hero.locator('[data-campaign-active="true"]').evaluate(el=>{
         const stage=el.querySelector(".bb-motion-stage").getBoundingClientRect();
         return [...el.querySelectorAll(".bb-motion-food")].map(node=>{
           const r=node.getBoundingClientRect();
           return r.height<=stage.height+2 && r.top>=stage.top-2 && r.bottom<=stage.bottom+2;
         });
       });
       assert(art.every(Boolean),"Desktop food artwork stays inside the stage");
     }
     const composition=await hero.locator('[data-campaign-active="true"]').evaluate(el=>{
       const panel=el.getBoundingClientRect(),title=el.querySelector(".campaign-title").getBoundingClientRect(),stage=el.querySelector(".bb-motion-stage").getBoundingClientRect(),copy=el.querySelector(".campaign-content").getBoundingClientRect(),cta=el.querySelector(".campaign-cta").getBoundingClientRect();
       return {layout:el.dataset.sceneLayout,titleCenter:(title.left+title.right)/2,panelCenter:(panel.left+panel.right)/2,stageLeft:stage.left,stageRight:stage.right,stageTop:stage.top,copyLeft:copy.left,copyRight:copy.right,titleBottom:title.bottom,ctaLeft:cta.left,ctaCenter:(cta.left+cta.right)/2,stageBottom:stage.bottom,ctaBottom:cta.bottom,panelLeft:panel.left,panelRight:panel.right,panelBottom:panel.bottom,stageWidth:stage.width,panelWidth:panel.width,stageHeight:stage.height};
     });
     if(n===1){
       assert(composition.copyRight<=composition.stageLeft+2,"Pre-order copy left, calendar right");
       const active=hero.locator('[data-campaign-active="true"]');
       assert.equal(await active.getAttribute("data-playing"),"false");
       assert.equal(await active.locator(".bb-art").evaluate(el=>el.getAnimations({subtree:true}).length),0);
       assert.equal(await active.locator(".bb-calendar3d .bb-datecells span").count(),5);
       assert.equal(await active.locator(".bb-selected-date.bb-weekend").count(),0);
       await page.screenshot({path:out+"/"+width+"-campaign-"+n+".png",animations:"disabled"});
       continue;
     }
     if(n===2){
       assert(composition.copyRight<=composition.stageLeft+2,"Combo headline and food remain separate");
       assert.equal(await hero.locator('[data-campaign-active="true"] .bb-combo-word').count(),2);
       assert.match(await hero.locator('[data-campaign-active="true"] .bb-combo-title').evaluate(el=>getComputedStyle(el).fontFamily),/Georgia/);
       assert.equal(await hero.locator('[data-campaign-active="true"] .bb-motion-eyebrow').count(),0);
       const lid=hero.locator('[data-campaign-active="true"] .bb-combo-lid-image');
       await lid.waitFor({state:"visible"});
       assert.deepEqual(await lid.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}),[447,282]);
       assert.equal(await lid.evaluate(img=>Number(getComputedStyle(img).opacity)),1);
     }
     if(n===3){
       assert(Math.abs(composition.titleCenter-composition.panelCenter)<4&&Math.abs(composition.ctaCenter-composition.panelCenter)<4,"Party centered title and CTA: "+JSON.stringify(composition));
       assert(composition.ctaBottom<composition.stageBottom-18,"CTA remains above carousel navigation");
       assert(Math.abs((composition.stageLeft+composition.stageRight)/2-composition.panelCenter)<=2,"Banquet art must be centered on the actual slide, not merely inside its own stage: "+JSON.stringify(composition));
       assert(composition.stageLeft>=composition.panelLeft-1&&composition.stageRight<=composition.panelRight+1&&Math.abs(composition.stageBottom-composition.panelBottom)<=1,"All banquet artwork fits within the slide: "+JSON.stringify(composition));
       if(width<=438)assert(Math.abs(composition.stageWidth-composition.panelWidth)<=2,"Full-width banquet artwork on phones: "+JSON.stringify(composition));
       assert.equal(await hero.locator('[data-campaign-active="true"]').getAttribute("data-party-artwork"),"environment");
       assert.equal(await hero.locator('[data-campaign-active="true"] .bb-party-signboard span').count(),3);
       const depth=hero.locator('[data-campaign-active="true"] .bb-party-depth');
       assert.equal(await depth.getAttribute("data-depth-playing"),"false","Reduced motion keeps the original banquet unchanged");
       assert.equal(await depth.evaluate(el=>el.getAnimations({subtree:true}).length),0);
     }
     const premium=hero.locator('[data-campaign-active="true"] .bb-motion-custom-art[data-artwork-source="bundled"] img');
     await premium.waitFor({state:"visible"});
     const expectedArtwork=["preorder-hero.webp","combo-golden-meal.webp","party-celebration-environment.webp"][n-1];
     await page.waitForFunction(expected=>{
       const img=document.querySelector('.customer-home-hero [data-campaign-active="true"] .bb-motion-custom-art[data-artwork-source="bundled"] img');
       return img&&img.complete&&img.naturalWidth===(expected==="party-celebration-environment.webp"?1440:expected==="combo-golden-meal.webp"?446:512)&&img.currentSrc.endsWith("/premium-artwork/"+expected);
     },expectedArtwork);
     const geometry=await premium.evaluate(img=>{
       const r=img.getBoundingClientRect(),stage=img.closest(".bb-motion-stage").getBoundingClientRect();
       const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
       const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0);
       const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
       const panel=img.closest("[data-motion-scene]").getBoundingClientRect();
       const fit=getComputedStyle(img).objectFit;
       return {fit,rect:{x:r.x,y:r.y,w:r.width,h:r.height},stageRect:{x:stage.x,y:stage.y,w:stage.width,h:stage.height},withinPanel:r.left>=panel.left-1&&r.right<=panel.right+1&&r.top>=panel.top-1&&r.bottom<=panel.bottom+1,inside:r.left>=stage.left-1&&r.right<=stage.right+1&&r.top>=stage.top-1&&r.bottom<=stage.bottom+1,transparent:pixels.some((v,i)=>i%4===3&&v===0),opaque:pixels.some((v,i)=>i%4===3&&v===255)};
     });
     assert(geometry.inside&&geometry.opaque&&(n===3?!geometry.transparent:geometry.transparent),"Premium artwork must decode and remain inside stage at "+width+"px, campaign "+n+": "+JSON.stringify(geometry));
     if(n===3)assert(geometry.withinPanel&&geometry.fit==="contain","Entire banquet composition must be visible, without crop or distortion");
     // Image.decode and geometry alone do not prove the compositor has painted the
     // meal. Verify the actual rendered pixels in the active food stage.
     await premium.evaluate(async img=>{await img.decode();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
     if(n===2){
       const box=await hero.locator('[data-campaign-active="true"] .bb-motion-stage').boundingBox();
       let ratio=0;
       for(let attempt=0;attempt<5;attempt++){
         const shot=await page.screenshot({animations:"disabled"});
         ratio=await page.evaluate(async ({encoded,box})=>{
           const img=new Image();img.src="data:image/png;base64,"+encoded;await img.decode();
           const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.floor(box.width));canvas.height=Math.max(1,Math.floor(box.height));
           const ctx=canvas.getContext("2d");ctx.drawImage(img,box.x,box.y,box.width,box.height,0,0,canvas.width,canvas.height);
           const px=ctx.getImageData(0,0,canvas.width,canvas.height).data;let count=0;
           for(let i=0;i<px.length;i+=4)if(px[i]>120&&px[i]>px[i+1]*1.12&&px[i+1]>px[i+2]*1.10)count++;
           return count/(px.length/4);
         },{encoded:shot.toString("base64"),box});
         if(ratio>.012)break;
         await page.waitForTimeout(160);
       }
       assert(ratio>.012,"Combo meal artwork must actually paint on "+width+"px viewport; warm food pixel ratio="+ratio);
     }
     await page.screenshot({path:out+"/"+width+"-campaign-"+n+".png",animations:"disabled"});
   }
   const second=hero.getByRole("button",{name:"Show campaign 2",exact:true});
   await second.click();
   await page.waitForFunction(()=>document.querySelector(".customer-home-hero .hero-campaign-dot[aria-label='Show campaign 2']")?.getAttribute("aria-current")==="true");
   assert.equal(await hero.locator('[data-campaign-active="true"][data-animation="NONE"]').count(),width===412?0:1,"Admin NONE preset must be preserved");
   const first=hero.getByRole("button",{name:"Show campaign 1",exact:true});
   await first.click();
   await page.waitForFunction(()=>document.querySelector(".customer-home-hero .hero-campaign-dot[aria-label='Show campaign 1']")?.getAttribute("aria-current")==="true");
   assert.equal(await hero.getByRole("button",{name:"Pause campaigns"}).count(),0,"Reduced motion must disable autoplay controls");
   const cta=hero.getByRole("button",{name:"Pre-order",exact:true});
   await cta.waitFor();
   if(width===412){
     const selectCampaign=async n=>{
       await hero.getByRole("button",{name:"Show campaign "+n,exact:true}).click();
       await page.waitForFunction(n=>document.querySelector(".customer-home-hero .hero-campaign-dot[aria-label='Show campaign "+n+"']")?.getAttribute("aria-current")==="true",n);
     };
     await page.emulateMedia({reducedMotion:"no-preference"});
     const motionControl=hero.locator(".bb-hero-focus-control");
     await motionControl.waitFor({state:"attached"});
     assert.equal(await motionControl.evaluate(el=>getComputedStyle(el).clipPath),"inset(50%)","Playback control stays out of the visual layout unless keyboard focused");
     for(const [n,name] of [[1,"preorder"],[2,"combo"],[3,"party"]]){
       if(n!==1)await selectCampaign(n);
       const activeScene=hero.locator('[data-campaign-active="true"]');
       if(n===1){
         assert.equal(await activeScene.getAttribute("data-playing"),"true");
         const stage=activeScene.locator(".bb-art");
         const states=await stage.evaluate(async el=>{
           const animations=el.getAnimations({subtree:true});
           const names=animations.map(a=>a.animationName);
           animations.forEach(a=>a.pause());await Promise.all(animations.map(a=>a.ready));
           const cloche=el.querySelector(".bb-cloche");
           animations.forEach(a=>a.currentTime=0);
           const closed=cloche.getBoundingClientRect().top;
           animations.forEach(a=>a.currentTime=3200);
           const open=cloche.getBoundingClientRect().top;
           return {names,closed,open};
         });
         for(const name of ["bb-floatcalendar","bb-tokenflight","bb-cloche-open","bb-steam-rise"])assert(states.names.includes(name),"Missing calendar motion "+name);
         assert(states.open<states.closed-12,"Cloche must visibly lift");
         await page.screenshot({path:out+"/412-preorder-motion-frame-1.png",animations:"allow"});
         await stage.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.play()));
         continue;
       }
       const canvas=activeScene.locator('.bb-motion-accents[data-engine="dotlottie"] canvas');
       await canvas.waitFor({state:"attached",timeout:15000});
       assert.equal(await activeScene.getAttribute("data-motion-scene"),name);
       assert.equal(await activeScene.getAttribute("data-playing"),"true");

       assert.equal(await canvas.evaluate(el=>!!el.closest(".bb-motion-stage")),true,"Motion effects are isolated from header and copy");
       await page.waitForFunction(()=>!document.querySelector('.customer-home-hero [data-campaign-active="false"] .bb-motion-accents :is(svg,canvas)'));
       const initialFrame=await activeScene.locator(".bb-motion-accents").getAttribute("data-frame");
       await page.waitForFunction(before=>{
         const node=document.querySelector('.customer-home-hero [data-campaign-active="true"] .bb-motion-accents[data-engine="dotlottie"]');
         if(!node||node.dataset.frame===before)return false;
         const c=node.querySelector("canvas");if(!c?.width||!c.height)return false;
         const pixels=c.getContext("2d")?.getImageData(0,0,c.width,c.height).data;
         return pixels&&pixels.some((value,i)=>i%4===3&&value>0);
       },initialFrame,{timeout:5000});
       await page.screenshot({path:out+"/412-"+name+"-motion-frame-1.png",animations:"allow"});
       const timing=await page.evaluate(()=>new Promise(resolve=>{
         const intervals=[];let last=0;
         const frame=now=>{if(last)intervals.push(now-last);last=now;
           if(intervals.length<30)requestAnimationFrame(frame);
           else {const sorted=[...intervals].sort((a,b)=>a-b);resolve({samples:intervals.length,meanMs:intervals.reduce((a,b)=>a+b,0)/intervals.length,p95Ms:sorted[Math.floor(sorted.length*.95)]});}
         };requestAnimationFrame(frame);
       }));
       console.log("Campaign frame timing (CI Chromium, not device certification)",name,JSON.stringify(timing));
       await page.screenshot({path:out+"/412-"+name+"-motion-frame-2.png",animations:"allow"});
        if(n===3){assert.equal(await activeScene.getAttribute("data-party-artwork"),"environment","Motion must preserve the approved banquet artwork");assert.equal(await activeScene.locator(".bb-party-signboard span").count(),3);assert.equal(await activeScene.locator(".bb-party-live").count(),0,"Fallback layers must not replace or obscure the reviewed artwork");}
        if(n===3){const depth=activeScene.locator(".bb-party-depth");assert.equal(await depth.getAttribute("data-depth-playing"),"true");assert.equal(await depth.locator(".bb-banquet-foil").count(),6);const tracks=await depth.evaluate(el=>({inside:!!el.closest(".bb-motion-stage"),pointer:getComputedStyle(el).pointerEvents,perspective:getComputedStyle(el).perspective,animations:el.getAnimations({subtree:true}).map(a=>a.animationName)}));assert(tracks.inside&&tracks.pointer==="none"&&tracks.perspective!=="none");for(const track of ["bb-banquet-lamp","bb-banquet-visible-steam","bb-banquet-foil-depth","bb-banquet-open-left","bb-banquet-open-right","bb-banquet-ribbon-float","bb-banquet-sheen-pass"])assert(tracks.animations.includes(track),"Missing banquet depth track: "+track);}
        if(n===3){const ribbon=activeScene.locator(".bb-banquet-ribbon-left");const first=await ribbon.evaluate(el=>({transform:getComputedStyle(el).transform,opacity:Number(getComputedStyle(el).opacity),w:el.offsetWidth,h:el.offsetHeight}));assert(first.w>12&&first.h>12&&first.opacity>0,"Ribbon must paint at a visible size");await page.waitForFunction(before=>{const el=document.querySelector('[data-campaign-active="true"] .bb-banquet-ribbon-left');return el&&getComputedStyle(el).transform!==before;},first.transform);const curtains=activeScene.locator(".bb-banquet-reveal");await page.waitForFunction(()=>[...document.querySelectorAll('[data-campaign-active="true"] .bb-banquet-reveal')].every(el=>Number(getComputedStyle(el).opacity)<.01));assert.equal(await curtains.count(),2,"Original banquet is revealed by both curtains");}
       if(n===2){
         const cycle=activeScene.locator(".bb-combo-cycle");
         await cycle.waitFor();
         const phases=await cycle.evaluate(async root=>{
           const lid=root.querySelector(".bb-combo-golden-lid"),meal=root.querySelector(".bb-combo-golden-meal");
           const stage=root.closest(".bb-motion-stage").getBoundingClientRect();
           const anims=root.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("bb-golden-"));
           if(anims.length!==3)throw Error("Three synchronized gold reveal tracks required");
           anims.forEach(a=>a.pause());await Promise.all(anims.map(a=>a.ready));
           const samples=[];
           for(const t of [100,1632,2650,3000,4500,4900]){
             anims.forEach(a=>a.currentTime=t);
             const lr=lid.getBoundingClientRect(),fr=meal.getBoundingClientRect();
             const img=meal.querySelector("img"),ir=img.getBoundingClientRect();
             const drawnWidth=Math.min(ir.width,ir.height*img.naturalWidth/img.naturalHeight);
             const drawnHeight=drawnWidth*img.naturalHeight/img.naturalWidth;
             const drawnLeft=ir.left+(ir.width-drawnWidth)/2,drawnTop=ir.bottom-drawnHeight;
             samples.push({t,top:lr.top,bottom:lr.bottom,left:lr.left,right:lr.right,foodWidth:drawnWidth,foodBottom:ir.bottom,foodInside:drawnLeft>=stage.left-2&&drawnLeft+drawnWidth<=stage.right+2&&drawnTop>=stage.top-2&&ir.bottom<=stage.bottom+2,lidOpacity:Number(getComputedStyle(lid).opacity),mealOpacity:Number(getComputedStyle(meal).opacity),inside:lr.top>=stage.top-2&&lr.bottom<=stage.bottom+2&&lr.left>=stage.left-2&&lr.right<=stage.right+2});
           }
           const panel=root.closest("[data-motion-scene]").getBoundingClientRect();
           const priorWorld=Math.min(panel.width*.49,stage.height*1.08);
           const priorPeak=Math.min(priorWorld*.8,Math.min(stage.height*.58,panel.width*.49*.54)*446/259)*1.22;
           return {samples,stageHeight:stage.height,priorPeak,repeat:anims.every(a=>a.effect.getTiming().iterations===Infinity)};
         });
         const [closed,opened,zoomed,held,returned,repeat]=phases.samples;
         assert(phases.repeat,"The golden lid repeats indefinitely while active");
         assert(phases.samples.every(p=>p.lidOpacity===1&&p.mealOpacity===1&&p.inside),"Lid and meal are opaque, with lid inside stage: "+JSON.stringify(phases));
         assert(closed.top-opened.top>phases.stageHeight*.12&&opened.bottom<closed.bottom-phases.stageHeight*.20,"Gold lid must lift visibly");
         assert(zoomed.foodWidth>=opened.foodWidth*1.49,"Visible food (not merely its container) must grow roughly 52% after reveal: "+JSON.stringify(phases));
         assert(zoomed.foodWidth>=phases.priorPeak*1.12,"The absolute peak meal must be at least 12% larger than the prior release, not just a smaller starting pose: "+JSON.stringify(phases));
         assert(held.foodWidth>=opened.foodWidth*1.49,"Hold the forward meal long enough to appreciate the movement");
         assert(phases.samples.every(p=>p.foodInside),"Zoomed food must remain inside the stage: "+JSON.stringify(phases));
         assert(Math.abs(returned.foodWidth-closed.foodWidth)<2,"Food returns to its starting size before closing");
         assert(Math.abs(returned.bottom-closed.bottom)<2&&Math.abs(repeat.top-closed.top)<2,"Lid closes then repeats with no jump");
         for(const [t,label] of [[100,"closed"],[1632,"opened"],[2650,"forward"],[3000,"forward-hold"],[4500,"reclosed"]]){
           await cycle.evaluate((root,time)=>root.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("bb-golden-")).forEach(a=>a.currentTime=time),t);
           await page.screenshot({path:out+"/412-combo-golden-"+label+".png",animations:"allow"});
         }
         await cycle.evaluate(root=>root.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("bb-golden-")).forEach(a=>a.play()));
       }
     }
     await page.emulateMedia({reducedMotion:"reduce"});
     await page.waitForFunction(()=>!document.querySelector('.customer-home-hero .bb-motion-accents :is(svg,canvas)'));
     for(const [n,label,title] of [[1,"Pre-order","Place Pre-Order"],[2,"Explore combos","Combo Deals"],[3,"Start party order","Create Party Order"]]){
       await selectCampaign(n);
       await hero.getByRole("button",{name:label,exact:true}).click();
       const dialog=n===1?page.locator(".bb-preorder-page"):page.getByRole("dialog").filter({hasText:title});
       await dialog.waitFor({state:"visible"});
       if(n===1){
         await dialog.getByRole("heading",{name:"Pre-order",exact:true}).waitFor();
         await dialog.getByRole("tab",{name:/Lunch/}).click();
         await dialog.getByText("Test Pre-Order Meal",{exact:true}).waitFor();
         assert.equal(await dialog.getByRole("group",{name:"Pickup date"}).getByRole("button").count(),7);
         assert.equal(await dialog.getByRole("button",{name:/Saturday.*Closed/}).isDisabled(),true);
         assert.equal(await dialog.getByRole("button",{name:/Sunday.*Closed/}).isDisabled(),true);
         await dialog.getByRole("button",{name:/12:00 PM/}).click();
         await dialog.getByRole("button",{name:/12:30 PM/}).click();
         assert.equal(await dialog.getByRole("button",{name:/12:30 PM/}).getAttribute("aria-pressed"),"true");
         assert.equal(await dialog.getByRole("button",{name:/1:00 PM/}).isDisabled(),false);
         assert.equal(await dialog.getByRole("group",{name:"Pickup slots"}).getByText(/left|Full/).count(),0);
         await dialog.getByRole("button",{name:"Done",exact:true}).click();
         assert.equal(await dialog.getByRole("button",{name:/12:30 PM/}).count(),1);
         await dialog.getByRole("button",{name:"Add one Test Pre-Order Meal"}).click();
         assert.equal(await dialog.getByTestId("preorder-checkout").count(),1);
         assert.match(await dialog.getByTestId("preorder-checkout").innerText(),/Sign in/);
         assert.equal(preorderPayload,null,"Browsing must not submit an order");
         assert.equal(await page.evaluate(()=>Boolean(window.__mockPreorderOpened)),false);
         console.log("Verified live future-date selector, available slots, unlimited slots, exclusive menu and authenticated checkout");
       }
       if(n===2){
         const filters=dialog.getByRole("group",{name:"Filter combo deals"});
         const all=filters.getByRole("button",{name:"All combos",exact:true});
         await all.waitFor();
         assert.equal(await all.getAttribute("aria-pressed"),"true");
         assert.deepEqual(await all.evaluate(el=>[getComputedStyle(el).color,getComputedStyle(el).backgroundColor]),["rgb(255, 255, 255)","rgb(20, 86, 62)"],"Selected filter must have visible high-contrast text");
         assert.match(await dialog.innerText(),/From ₹99/);
         const card=dialog.getByTestId("curated-combo-card").filter({hasText:"Paneer lunch deal"});
         await card.waitFor();
         await card.getByRole("button",{name:"What's included"}).click();
         await card.locator("li").filter({hasText:"Lemon Soda"}).waitFor();
         assert.equal(await dialog.getByTestId("curated-combo-card").count(),3);
         await dialog.getByRole("button",{name:"Veg only",exact:true}).click();
         assert.equal(await dialog.getByTestId("curated-combo-card").count(),2);
         assert.equal(await dialog.getByTestId("curated-combo-card").filter({hasText:"Unavailable legacy deal"}).getByRole("button",{name:"Add to cart"}).count(),0);
         await card.getByRole("button",{name:"Add to cart"}).click();
         await page.waitForFunction(()=>JSON.parse(localStorage.getItem("bro_cart_1")||"[]").some(i=>i.id===31&&i.quantity===1&&i.price===99&&i.locationId===1));
         await card.getByRole("button",{name:"Add one more"}).click();
         await page.waitForFunction(()=>JSON.parse(localStorage.getItem("bro_cart_1")||"[]").some(i=>i.id===31&&i.quantity===2));
         await page.screenshot({path:out+"/412-curated-combos.png",animations:"disabled"});
         await card.getByRole("button",{name:"Remove one"}).click();
         await card.getByRole("button",{name:"Remove one"}).click();
         await page.waitForFunction(()=>!JSON.parse(localStorage.getItem("bro_cart_1")||"[]").some(i=>i.id===31));
         console.log("Verified fixed combo catalogue, actual sale ID, savings, diet filter and quantity; mock API, no payment");
       }
       if(n===1){await page.screenshot({path:out+"/412-exclusive-preorders.png",animations:"disabled"});await dialog.getByRole("button",{name:"Back",exact:true}).click();await page.waitForURL(origin+"/");await home.waitFor();}else await page.keyboard.press("Escape");
       await dialog.waitFor({state:"hidden"});
     }
     // Reload the same food court with an empty API catalogue.
     await page.route("https://api.broandbro.in/api/combos**",route=>{const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, OPTIONS"};return route.request().method()==="OPTIONS"?route.fulfill({status:204,headers}):route.fulfill({json:[],headers});});
     await page.reload();
     await home.waitFor();
     await selectCampaign(2);
     await hero.getByRole("button",{name:"Explore combos",exact:true}).click();
     const empty=page.getByTestId("combo-location-empty");
     await empty.waitFor();
     assert.equal(await page.getByRole("group",{name:"Filter combo deals"}).count(),0,"Empty catalogue must not display useless filters");
     await empty.getByRole("heading",{name:"No combos at this food court yet"}).waitFor();
     await page.screenshot({path:out+"/412-combo-empty.png",animations:"disabled"});
     await empty.getByRole("button",{name:"Explore menu",exact:true}).click();
     await empty.waitFor({state:"hidden"});
     await home.waitFor();
     await selectCampaign(1);
   }
   const geometry=await Promise.all([hero.boundingBox(),cta.boundingBox(),search.boundingBox()]);
   assert(geometry.every(Boolean),"Hero controls must be visible");
   assert(geometry[0].height<=(width<1024?365:250) && geometry[1].y>=geometry[2].y+geometry[2].height && geometry[1].y+geometry[1].height<=geometry[0].y+geometry[0].height,"Hero action must not overlap search or overflow");
   {
     if(width<1024){
       const diet=header.getByRole("group",{name:"Dietary preference"});
       const veg=diet.getByRole("switch",{name:"Veg only"});
       assert.equal(await veg.getAttribute("aria-checked"),"false");
       await veg.click();
       assert.equal(await veg.getAttribute("aria-checked"),"true");
       await home.locator("section[id='Biscuits'] article").waitFor();
       await veg.click();
       assert.equal(await veg.getAttribute("aria-checked"),"false");
       assert.equal(await diet.getByRole("button",{name:"More dietary options"}).count(),0,"No dropdown on mobile");
       assert.equal(await diet.getByRole("switch").count(),1);
       await home.locator("section[id='Lunch%20Meals'] article").filter({hasText:"Combo Meal"}).first().waitFor();
     }else{
       const diet=header.getByRole("group",{name:"Dietary preference"});
       assert.equal(await diet.getByRole("button").count(),3);
       await diet.getByRole("button",{name:"Non-Veg",exact:true}).click();
       await home.locator("section[id='Lunch%20Meals'] article").waitFor();
       assert.equal(await home.locator("section[id='Biscuits']").count(),0);
       await diet.getByRole("button",{name:"Veg",exact:true}).click();
       assert.equal(await diet.getByRole("button",{name:"Veg",exact:true}).getAttribute("aria-pressed"),"true");
       await diet.getByRole("button",{name:"All food",exact:true}).click();
     }
     await single.waitFor();
   }
   await search.fill("Oreo");
   await home.getByRole("heading",{name:"Search results",exact:true}).waitFor();
   assert.equal(await home.locator(".bb-store-hero .bb-hero-carousel").isVisible(),false,"Search results must not be buried below promotions");
   await search.waitFor();
   assert.equal(await search.inputValue(),"Oreo","Search field stays usable inside the canvas");
   await home.locator("section[id='Biscuits'] .customer-menu-card").waitFor();
   await home.locator("section[id='Lunch%20Meals']").waitFor({state:"detached"});
   await search.fill("");
   await home.locator("section[id='Lunch%20Meals']").waitFor();
   const hall=home.getByTestId("hall-of-happiness-section");
   await hall.getByText("A Bro & Bro celebration",{exact:true}).waitFor();
   assert.equal(await hall.getByText("Client Nane",{exact:true}).count(),0);
   const memoryAction=hall.getByRole("button",{name:"View memory: A Bro & Bro celebration"});
   assert.equal(await hall.getByText("View story",{exact:true}).count(),0,"No redundant photo overlay button");
   assert.equal(await memoryAction.getByText("A Bro & Bro celebration",{exact:true}).count(),1,"Title must be part of the story action");
   assert.equal(await memoryAction.locator(".bb-community-photo").count(),1,"Photo and title share one accessible action");
   await hall.getByRole("link",{name:"View All",exact:true}).waitFor();
   const memoryVisual=await hall.evaluate(el=>{
     const card=el.querySelector(".bb-memory-card"),photo=card.querySelector(".bb-community-photo"),style=getComputedStyle(el);
     return {border:style.borderTopWidth,background:style.backgroundColor,cardWidth:card.getBoundingClientRect().width,photoWidth:photo.getBoundingClientRect().width,photoHeight:photo.getBoundingClientRect().height};
   });
   assert(memoryVisual.border==="0px"&&memoryVisual.background==="rgba(0, 0, 0, 0)"&&Math.abs(memoryVisual.cardWidth-memoryVisual.photoWidth)<2&&memoryVisual.photoHeight>0&&memoryVisual.photoHeight<=126,"Borderless photo-first memory layout: "+JSON.stringify(memoryVisual));
   await memoryAction.getByText("A Bro & Bro celebration",{exact:true}).click();
   const story=page.getByRole("dialog",{name:"Hall of Happiness"});
   await story.waitFor();
   assert.equal(await story.getByText("A Bro & Bro celebration",{exact:true}).count(),1);
   assert.equal(await story.getByRole("button",{name:"Previous",exact:true}).isEnabled(),false);
   if(width!==320&&width!==390){
      await story.getByRole("button",{name:"Next",exact:true}).click();
      await story.getByText("Team celebration",{exact:true}).waitFor();
      await story.getByRole("button",{name:"Previous",exact:true}).click();
      await story.getByText("A Bro & Bro celebration",{exact:true}).waitFor();
   }else assert.equal(await story.getByRole("button",{name:"Next",exact:true}).isEnabled(),false);
   await page.screenshot({path:out+"/"+width+"-story.png",animations:"disabled"});
   await story.getByRole("button",{name:"Close",exact:true}).click();
   await story.waitFor({state:"hidden"});
   assert(await hall.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector(".customer-home-compact main"))&Node.DOCUMENT_POSITION_FOLLOWING)));
   const featuredCard=await home.locator(".bb-store-featured article").first().boundingBox();
   assert(featuredCard&&Math.abs(featuredCard.width-reference.width)<1&&Math.abs(featuredCard.height-reference.height)<1,"Discovery and category cards must be identical in size");
   await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
   await page.waitForFunction(()=>window.scrollY===0);
   await page.waitForFunction(()=>{const hero=document.querySelector(".bb-store-hero .customer-home-hero");const slide=hero?.querySelector('[data-campaign-active="true"]');return hero&&slide&&Math.abs(slide.getBoundingClientRect().left-hero.getBoundingClientRect().left)<2;});
   const sparse=width===320||width===390;
   if (width===320) {
     const marquee=home.locator(".category-marquee").first();
     await marquee.scrollIntoViewIfNeeded();
     assert(await marquee.evaluate(el=>el.scrollWidth>el.clientWidth),"Mobile fixture has overflowing categories");
     await marquee.evaluate(el=>{el.scrollLeft=0;});
     await page.emulateMedia({reducedMotion:"no-preference"});
     await page.waitForFunction(()=>document.querySelector(".category-marquee").scrollLeft>8,{},{timeout:8000});
     await marquee.evaluate(el=>{el.scrollLeft=el.scrollWidth-el.clientWidth;});
     await page.waitForFunction(()=>document.querySelector(".category-marquee").scrollLeft<10,{},{timeout:9000});
     const retailScene=home.locator(".bb-retail-section");
     await retailScene.scrollIntoViewIfNeeded();
     // A category with published AI motion artwork animates its own layers; others keep their still.
     const stage=retailScene.locator(".bb-retail-tile--motion .rma");
     await stage.waitFor();
     assert.equal(await retailScene.locator(".bb-retail-tile--motion").count(),1,"Only the category with motion artwork animates");
     await page.waitForFunction(()=>{
       const root=document.querySelector(".bb-retail-tile--motion .rma");
       const art=root?.closest(".bb-retail-art");
       const hero=root?.querySelector(".rma-hero .rma-move");
       const left=root?.querySelector(".rma-companion--left .rma-move");
       const pieces=root?.querySelectorAll(".rma-piece .rma-move")||[];
       return root?.dataset.entered==="true" && hero && left && pieces.length===4 &&
         hero.getBoundingClientRect().top < art.getBoundingClientRect().top-4 &&
         getComputedStyle(hero).animationName.includes("rma-hero") &&
         getComputedStyle(hero).transform!==getComputedStyle(left).transform &&
         new Set([...pieces].map(p=>p.getBoundingClientRect().left.toFixed(0))).size===pieces.length;
     },{},{timeout:12000});
     // Every layer must visibly move on the small tile, not only the centre pack.
     const travel=await stage.evaluate(async root=>{
       const nodes=[...root.querySelectorAll(".rma-plane img")],seen=nodes.map(()=>[]);
       for(const until=performance.now()+8500;performance.now()<until;){
         nodes.forEach((node,i)=>{const r=node.getBoundingClientRect(),o=root.getBoundingClientRect();seen[i].push([r.x+r.width/2-o.x,r.y+r.height/2-o.y]);});
         await new Promise(resolve=>setTimeout(resolve,60));
       }
       return seen.map(path=>Math.hypot(...[0,1].map(axis=>Math.max(...path.map(p=>p[axis]))-Math.min(...path.map(p=>p[axis])))));
     });
     assert(travel.length===7&&travel.every(distance=>distance>=5),"A layer looks frozen on the home tile: "+JSON.stringify(travel));
     await page.waitForTimeout(1900);
     await page.screenshot({path:out+"/320-retail-motion.png"});
     await page.emulateMedia({reducedMotion:"reduce"});
     await page.waitForFunction(()=>getComputedStyle(document.querySelector(".bb-retail-tile--motion .rma-hero .rma-move")).animationName==="none");
     assert.equal(await home.locator(".bb-retail-tile:not(.bb-retail-tile--motion) .bb-retail-art img").first().evaluate(el=>getComputedStyle(el).animationName),"none");
     await marquee.evaluate(el=>{el.scrollLeft=0;});
     await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
   }
   assert.equal(await home.locator(".bb-retail-tile").count(),sparse?2:5,"All fixture retail categories must render");
   assert.equal(await hall.locator(".bb-community-card").count(),sparse?1:3,"All fixture memories must render");
   if(sparse){
     assert.equal(await hall.locator(".bb-community-carousel").count(),0,"Single memory must use compact story row");
     const retailHeight=await home.locator(".bb-retail-rail").evaluate(el=>el.getBoundingClientRect().height);
     // Few categories get larger tiles, so the motion can be seen.
     assert(retailHeight<=126,"Sparse retail categories must remain compact with room for pop-out motion");
   }
   if(width<1024){
     const strip=home.locator(".bb-retail-section");
     await strip.getByRole("link",{name:"View All",exact:true}).waitFor();
     assert.equal(await strip.locator(".bb-retail-symbol").count(),0,"No redundant shopping bag decoration");
     const visuals=await strip.evaluate(el=>{
       const tile=el.querySelector(".bb-retail-tile"), style=getComputedStyle(el), t=getComputedStyle(tile);
       return {border:style.borderTopWidth,tileBorder:t.borderTopWidth,background:style.backgroundColor,height:el.getBoundingClientRect().height,images:el.querySelectorAll(".bb-retail-art > img.bb-retail-poster, .bb-retail-art .rma-fallback").length,tiles:el.querySelectorAll(".bb-retail-tile").length};
     });
     assert(visuals.border==="0px"&&visuals.tileBorder==="0px"&&visuals.background==="rgba(0, 0, 0, 0)"&&visuals.height<=(sparse?178:165)&&visuals.images===visuals.tiles,"Lightweight retail strip must avoid nested boxes: "+JSON.stringify(visuals));
   }
   const fidelity=await home.evaluate(el=>{
     const rect=s=>{const r=el.querySelector(s)?.getBoundingClientRect();return r?{x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,right:r.right}:null;};
     return {header:rect(".bb-store-header"),hero:rect(".bb-store-hero"),categories:rect(".bb-store-categories"),featured:rect(".bb-store-featured"),retail:rect(".bb-store-snacks"),community:rect(".bb-store-community"),catalog:rect(".bb-store-menu")};
   });
   if(width<768){
     // Approved inline selector adds a dedicated 44px touch-target row and 6px gap.
     assert(fidelity.header.h<=109,"Location-first header must remain compact with 44px touch targets");
     const controls=await header.locator(".bb-store-diet-compact button").evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right};}));
     // Compare against the complete 44px search control, not its shorter text input.
     const searchRect=await header.locator(".bb-store-search").boundingBox();
     assert(searchRect&&searchRect.height>=44&&controls.length===1&&controls.every(r=>r.h>=44&&r.w>=44&&Math.abs((r.y+r.h/2)-(searchRect.y+searchRect.height/2))<=2&&r.x>=searchRect.x+searchRect.width-1&&r.right<=width),"Compact filter must share search row with accessible touch targets: "+JSON.stringify({width,searchRect,controls}));
     assert.equal(await header.locator(".bb-store-diet").isVisible(),false,"No dedicated mobile diet strip");
     assert(fidelity.hero.h<=305 && fidelity.hero.h/844<=0.37,"Combined hero must not dominate the first viewport: "+JSON.stringify(fidelity));
     const firstFoldProduct=await home.locator(".bb-store-featured article").first().boundingBox();
     const bottomNav=await page.getByTestId("storefront-bottom-nav").boundingBox();
     assert(firstFoldProduct&&bottomNav&&firstFoldProduct.y+firstFoldProduct.height<=bottomNav.y,"At least one complete featured food card must be visible above navigation on initial home view");
     assert(fidelity.featured.y<fidelity.retail.y&&fidelity.retail.y<fidelity.community.y&&fidelity.community.y<fidelity.catalog.y,"Reference mobile section order");
     assert(fidelity.community.bottom<=844+220,"Community board should remain within a short scroll: "+JSON.stringify(fidelity));
   }
   if(width>=1024){
     assert(fidelity.hero.x<fidelity.community.x&&Math.abs(fidelity.hero.y-fidelity.community.y)<3,"Reference desktop top aligned hero/community");
     assert(fidelity.featured.x<fidelity.retail.x&&Math.abs(fidelity.featured.y-fidelity.retail.y)<3,"Reference desktop side by side meal and snack rails");
     assert(await home.locator(".bb-retail-section").isVisible(),"Desktop shows the same retail categories as mobile");
     // Production can legitimately have community disabled for a location.
     // Temporarily remove its rendered child to exercise that exact layout state.
     const emptyCommunity=await home.evaluate(el=>{
       const layout=el.querySelector(".bb-store-layout");
       const community=layout.querySelector(".bb-store-community");
       const children=[...community.childNodes];
       try {
         children.forEach(node=>node.remove());
         const hero=layout.querySelector(".bb-store-hero").getBoundingClientRect();
         const categories=layout.querySelector(".bb-store-categories").getBoundingClientRect();
         const featured=layout.querySelector(".bb-store-featured").getBoundingClientRect();
         const snacks=layout.querySelector(".bb-store-snacks").getBoundingClientRect();
         const menu=layout.querySelector(".bb-store-menu").getBoundingClientRect();
         return {hero:hero.width,categories:categories.width,menu:menu.width,featured:featured.width,snacks:snacks.width,gap:snacks.left-featured.right,hidden:getComputedStyle(community).display==="none"};
       } finally {children.forEach(node=>community.appendChild(node));}
     });
     assert(emptyCommunity.hidden&&Math.abs(emptyCommunity.hero-emptyCommunity.menu)<2&&Math.abs(emptyCommunity.categories-emptyCommunity.menu)<2&&Math.abs(emptyCommunity.featured-emptyCommunity.snacks)<2&&Math.abs(emptyCommunity.featured+emptyCommunity.snacks+emptyCommunity.gap-emptyCommunity.menu)<2,"Desktop must reclaim unused community space: "+JSON.stringify(emptyCommunity));
     if(width>=1280){
       const searchBox=await header.locator(".bb-store-search").boundingBox();
       const dietBox=await header.locator(".bb-store-diet").boundingBox();
       assert(searchBox&&dietBox&&searchBox.width>=200&&Math.abs(searchBox.y+searchBox.height/2-dietBox.y-dietBox.height/2)<2&&searchBox.x+searchBox.width<=dietBox.x+1,"Desktop search and compact diet controls share a non-overlapping row");
     }

   }
   console.log("Mockup geometry "+width+"px: "+JSON.stringify(fidelity));
   if(width<1024){
     await page.getByTestId("storefront-bottom-nav").getByRole("link",{name:"Login",exact:true}).click();
     await page.waitForURL(origin+"/login");
     for(const role of ["Customer","Partner","Supplier"]) await page.getByRole("button",{name:new RegExp("^"+role+" Login")}).waitFor();
     await page.goto(origin+"/");
     await home.waitFor();
   }
   await page.screenshot({path:out+"/"+width+"-approved-storefront.png",animations:"disabled"});
   await page.screenshot({path:out+"/"+width+"-full-storefront.png",fullPage:true,animations:"disabled"});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"No horizontal page overflow");
   if(width<1024){
     const dock=page.getByTestId("storefront-bottom-nav");
     await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
     await page.waitForFunction(()=>document.querySelector('[data-testid="storefront-bottom-nav"]')?.dataset.scrollHidden==="false");
     assert(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight>160),"Home must have enough content to test scroll navigation");
     await page.evaluate(()=>window.scrollTo({top:140,behavior:"instant"}));
     await page.waitForFunction(()=>document.querySelector('[data-testid="storefront-bottom-nav"]')?.dataset.scrollHidden==="true");
     assert.equal(await dock.getAttribute("aria-hidden"),"true","Hidden dock must be excluded from accessibility tree");
     await page.evaluate(()=>window.scrollTo({top:70,behavior:"instant"}));
     await page.waitForFunction(()=>document.querySelector('[data-testid="storefront-bottom-nav"]')?.dataset.scrollHidden==="false");
     assert.equal(await dock.getAttribute("aria-hidden"),"false","Upward scrolling reveals the dock");
     await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
   }
   await single.getByRole("button",{name:"Add to cart",exact:true}).click();
   assert.equal(await page.locator(".bb-live-flight").count(),0,"Reduced-motion must disable cart flight");
   const added=await single.boundingBox();
   assert(added&&Math.abs(added.width-singleReference.width)<1&&Math.abs(added.height-singleReference.height)<1,"Quantity control must not resize product card");
   assert.equal(await page.getByTestId("sticky-cart-bar").count(),0,"The cart summary must be integrated into the navigation, not a second overlay");
   if(width<1024){
     const nav=page.getByTestId("storefront-bottom-nav");
     assert.equal(await nav.locator("a,button").count(),3,"Exactly three primary tabs");
     await nav.getByRole("link",{name:"Home",exact:true}).waitFor();
     await nav.getByRole("link",{name:"Login",exact:true}).waitFor();
     assert.equal(await nav.getByRole("link",{name:"Explore",exact:true}).count(),0);
     assert.equal(await header.getByRole("button",{name:"Open cart",exact:true}).count(),0);
     assert.equal(await header.getByRole("link",{name:"Sign in",exact:true}).count(),0);
     const cart=nav.getByRole("button",{name:/^Cart,/});
     const icon=cart.locator(".bb-customer-cart-icon > svg");
     const label=cart.locator(".bb-customer-cart-label");
     await icon.waitFor();
     await label.waitFor();
     const contrast=await cart.evaluate(el=>{
       const icon=el.querySelector(".bb-customer-cart-icon > svg"),label=el.querySelector(".bb-customer-cart-label");
       const a=getComputedStyle(icon),b=getComputedStyle(label);
       return {icon:a.color,label:b.color,iconVisible:a.visibility==="visible"&&Number(a.opacity)>0,labelVisible:b.visibility==="visible"&&Number(b.opacity)>0};
     });
     assert(contrast.iconVisible&&contrast.labelVisible&&contrast.icon!=="rgb(255, 255, 255)"&&contrast.label!=="rgb(255, 255, 255)","Cart icon and label must be readable on light navigation: "+JSON.stringify(contrast));
     assert.match(await label.innerText(),/^Cart · ₹/);
     const bounds=await nav.boundingBox();
     assert(bounds&&bounds.height<=72,"Single bottom navigation must not obscure the menu");
   }
   const cartButton=width<1024?page.getByTestId("storefront-bottom-nav").getByRole("button",{name:/Cart, 1 items/}):header.getByRole("button",{name:"Open cart",exact:true});
   await cartButton.waitFor();
   const toast=page.getByTestId("cart-added-toast");
   await toast.waitFor();
   const toastBounds=await toast.boundingBox();
   if(width<1024){
     const navBounds=await page.getByTestId("storefront-bottom-nav").boundingBox();
     assert(toastBounds&&navBounds&&toastBounds.y+toastBounds.height<navBounds.y,"Toast must not overlap bottom navigation");
   }
   await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
   await page.waitForFunction(()=>window.scrollY===0);
   await page.screenshot({path:out+"/"+width+"-home.png",animations:"disabled"});
   if(width<1024){
      // The dock is intentionally hidden during downward browsing, including with a cart.
      // Allow the short post-add reveal to expire before exercising a new scroll.
      await page.waitForTimeout(1000);
      await page.evaluate(()=>window.scrollTo({top:140,left:0,behavior:"instant"}));
      await page.waitForFunction(()=>document.querySelector('[data-testid="storefront-bottom-nav"]')?.dataset.scrollHidden==="true");
      await page.screenshot({path:out+"/"+width+"-scroll.png",animations:"disabled"});
      await page.evaluate(()=>window.scrollTo({top:70,left:0,behavior:"instant"}));
      await page.waitForFunction(()=>document.querySelector('[data-testid="storefront-bottom-nav"]')?.dataset.scrollHidden==="false");
      await cartButton.waitFor();
   }
   await cartButton.click();
   await page.getByRole("dialog").getByText("Your Cart",{exact:true}).waitFor();
   const recommendations=page.getByRole("region",{name:"Suggested with your order"});
   await recommendations.getByRole("button",{name:"Add Lemon Soda",exact:true}).waitFor();
   assert.equal(await recommendations.getByRole("button",{name:/^Add /}).count(),1);
   await page.screenshot({path:out+"/"+width+"-cart-recommendations.png",animations:"disabled"});
   if(width===320){
     const accepted=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/recommendations/interactions"&&req.method()==="POST"&&req.postDataJSON()?.interactionType==="ACCEPTED");
     await recommendations.getByRole("button",{name:"Add Lemon Soda",exact:true}).click();
     const payload=(await accepted).postDataJSON();
     assert.match(payload.sessionId,/^rec-v1:[0-9a-f-]{36}$/);
     assert.equal(payload.recommendedItemId,12);
     await page.waitForFunction(token=>JSON.parse(localStorage.getItem("bro_cart_1")||"[]").some(i=>Number(i.id)===12&&"rec-v1:"+i.recommendationReference===token),payload.sessionId);
     await recommendations.waitFor({state:"hidden"});
   }else{
     await recommendations.getByRole("button",{name:"Dismiss recommendations"}).click();
     await recommendations.waitFor({state:"hidden"});
   }
   assert.equal(await page.getByRole("dialog").getByText("Your Cart",{exact:true}).count(),1,"Recommendation actions must not close cart");

   if(width===390){
     await page.emulateMedia({reducedMotion:"no-preference"});
     await page.goto(origin+"/");

     const motionCard=page.locator("section[id='Lunch%20Meals'] article").first();
     await motionCard.getByRole("button",{name:"Add to cart",exact:true}).click();
     await page.locator(".bb-live-flight").waitFor({state:"attached",timeout:5000});
     await page.locator(".bb-live-flight").waitFor({state:"detached",timeout:5000});
     await page.getByTestId("storefront-bottom-nav").getByRole("button",{name:/Cart, 2 items/}).waitFor();
     console.log("Normal motion: cart flight completed and cart count updated");
   }
   // Reproduce the production retail screenshot: two products, one broken and one missing photo.
   await page.route("https://api.broandbro.in/api/mrp-product/products**",async route=>{
     const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, OPTIONS"};
     if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
     return route.fulfill({headers,json:[
       {id:901,name:"Coca-Cola Can 300ml",categoryName:"Drinks",sellingPrice:40,available:true,isVeg:true,availableQuantity:8,locationId:1,imageUrl:origin+"/layout-fixture-broken.svg"},
       {id:902,name:"Oreo Vanilla Creme 120g",categoryName:"Biscuits",sellingPrice:40,available:true,isVeg:true,availableQuantity:8,locationId:1}
     ]});
   });
   await page.goto(origin+"/essentials");
   const shop=page.locator(".bb-retail-page");
   const cards=shop.locator(".bb-retail-product");
   await cards.nth(1).waitFor();
   assert.equal(await cards.count(),2);
   await shop.getByRole("heading",{name:"Shop all products",exact:true}).waitFor();
   for(const item of await cards.all()){
     await item.locator(".bb-retail-media img").waitFor();
     await item.locator(".bb-retail-media img").evaluate(async img=>{if(!img.complete)await new Promise(resolve=>{img.addEventListener("load",resolve,{once:true});img.addEventListener("error",resolve,{once:true});});}).catch(()=>{});
   }
   await page.waitForFunction(()=>Array.from(document.querySelectorAll(".bb-retail-media img")).length===2 && Array.from(document.querySelectorAll(".bb-retail-media img")).every(img=>img.complete&&img.naturalWidth>0));
   // At 390px the prior motion test enables normal motion. Measure only once
   // the retail grid's entrance animation has settled, not mid-transform.
   await shop.locator(".bb-retail-grid").evaluate(async el=>{
     await Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{})));
   });
   const initial=await cards.first().boundingBox();
   await cards.first().getByRole("button",{name:"Add Coca-Cola Can 300ml to cart"}).click();
   await cards.first().getByRole("button",{name:"Remove one Coca-Cola Can 300ml"}).waitFor();
   const afterAdd=await cards.first().boundingBox();
   assert(Math.abs(initial.height-afterAdd.height)<1&&Math.abs(initial.width-afterAdd.width)<1,"Retail add must not resize cards");
   if(width<600){
     const pair=await cards.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
     assert(pair.length===2&&Math.abs(pair[1].y-pair[0].y)<1&&pair[1].x>pair[0].x&&Math.abs(pair[0].w-pair[1].w)<1,"Two retail products must fill an equal two-column row: "+JSON.stringify(pair));
   }
   await page.screenshot({path:out+"/"+width+"-retail-all.png",animations:"disabled"});
   await shop.getByRole("button",{name:"Drinks",exact:true}).click();
   await shop.getByRole("heading",{name:"Drinks",exact:true}).waitFor();
   assert.equal(await cards.count(),1);
   await shop.getByText("1 item",{exact:true}).waitFor();
   const row=await cards.first().boundingBox();
   assert(row.height<=115 && row.width>row.height*2,"Single retail result must be compact and horizontal");
   assert.equal(await page.getByRole("navigation",{name:"Customer navigation"}).count(),0,"Retail must not mount the home dock");
   await shop.getByRole("button",{name:/Open cart,/}).waitFor();
   await page.screenshot({path:out+"/"+width+"-retail-drinks.png",animations:"disabled"});
   await shop.getByRole("searchbox",{name:"Search snacks and drinks"}).fill("not in catalogue");
   await shop.getByText("No products match your selection.",{exact:true}).waitFor();
   await shop.getByRole("button",{name:"View all products",exact:true}).click();
   await cards.nth(1).waitFor();
   const retailFit=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,header:document.querySelector(".bb-retail-header-inner").scrollWidth,headerClient:document.querySelector(".bb-retail-header-inner").clientWidth}));
   assert(retailFit.document<=retailFit.viewport+1&&retailFit.header<=retailFit.headerClient+1,"Retail page must not overflow: "+JSON.stringify(retailFit));
   if(width===390){
     await page.goto(origin+"/search");
     await page.waitForURL(url=>url.pathname==="/");
     await page.getByRole("searchbox",{name:"Search menu"}).waitFor();
     assert.equal(await page.getByTestId("storefront-bottom-nav").locator("a,button").count(),3);
   }
   console.log("Verified retail image recovery, card geometry, cart control and category filtering at "+width+"px");
   console.log("Verified uniform menu card dimensions across every category at "+width+"px");
  } finally {await context.close();}
 }
} finally {await browser.close();}
