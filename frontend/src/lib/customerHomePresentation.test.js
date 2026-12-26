import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { menuDishes, meaningfulMemoryText, isRegularMenuItem } from "./customerHomePresentation.js";
const read = path => readFileSync(new URL(path,import.meta.url),"utf8");
test("memory captions suppress only editorial placeholders",()=>{
 for(const value of [null,undefined,""," Caption ","Client Nane","CLIENT NAME","description","placeholder"]) assert.equal(meaningfulMemoryText(value),"");
 assert.equal(meaningfulMemoryText(" Family celebration "),"Family celebration");
 assert.equal(meaningfulMemoryText("Client name announcement"),"Client name announcement");
});
test("homepage places discovery, retail and community before the full menu and adapts only single-item categories",()=>{
 const route=read("../routes/index.jsx");
 assert.ok(route.indexOf("<WallHomeSection />")>route.indexOf("bb-store-featured"));
 assert.ok(route.indexOf("<WallHomeSection />")<route.indexOf('<main className="bb-store-menu"'));
 assert.match(route,/availableForDiscovery/);
 assert.doesNotMatch(route,/customer-menu-single|customer-home-pair|customer-menu-tablet|customer-menu-desktop/);
 assert.match(route,/horizontal=\{items.length === 1\}/);
 assert.match(route,/single=\{items.length === 1\}/);
 assert.equal((route.match(/<MenuRow /g)||[]).length,2);
 const row=read("../components/home/MenuRow.jsx");
 assert.match(row,/customer-menu-rail\$\{single \? " bb-single-rail" : ""\}/);
 assert.match(row,/role="region" aria-label=\{label\}/);
 assert.match(route,/className="customer-menu-slide"/);
 assert.match(route,/<MenuItemCard item=\{item\} onRequestLocation=\{requestOrderingLocation\} compact \/>/);
 assert.match(route,/customer-storefront.css/);
 assert.match(route,/CustomerStorefrontHeader/);
 assert.doesNotMatch(route,/<GuestOrderNotice/);
 assert.match(route,/<ImmersiveHomeHero locationId=\{activeLocationId\} showOverlayControls=\{false\} header=\{isMobile \? storefrontHeader : null\}/);
 const hero=read("../components/home/ImmersiveHomeHero.jsx");
 assert.match(hero,/className="bb-hero-controls"/);
 assert.match(hero,/bb-unified-canvas/);
 assert.match(read("../styles/unified-home-canvas.css"),/\.bb-unified-canvas \.bb-store-header \{background:transparent/);
});
test("compact cards preserve product detail and cart actions",()=>{
 const card=read("../components/MenuItemCard.jsx");
 assert.match(card,/addItem\(item\)/);
 assert.match(card,/decreaseItem\(item\)/);
 assert.match(card,/ProductDetailDialog/);
 const css=read("../styles/customer-storefront.css");
 assert.match(css,/--store-card-width:clamp/);
 assert.match(css,/--store-card-height:128px/);
 assert.match(css,/--store-photo-height:70px/);
 assert.match(css,/flex:0 0 var\(--store-card-width\)/);
 assert.doesNotMatch(css,/customer-menu-card-horizontal|customer-home-pair|customer-menu-single/);
 const experience=read("../styles/storefront-experience.css");
 assert.match(experience,/\.bb-single-rail \.customer-menu-card\.customer-menu-card-horizontal/);
 assert.match(experience,/height:84px;min-height:84px;max-height:84px/);
});

test("homepage has one cart action, truthful discovery copy and compact sparse sections",()=>{
 const route=read("../routes/index.jsx");
 const nav=read("../components/shared/MobileMenu.jsx");
 const sticky=read("../components/StickyCartBar.jsx");
 const header=read("../components/home/CustomerStorefrontHeader.jsx");
 const toast=read("../components/Toast.jsx");
 const retail=read("../components/home/HomeMrpProductsSection.jsx");
 const hall=read("../components/wall/WallHomeSection.jsx");
 const css=read("../styles/customer-storefront.css");
 assert.match(route,/id="bb-featured-heading">\{period.title\}/);
 assert.match(route,/prioritizeForPeriod/);
 assert.doesNotMatch(route,/Today's Specials/);
 assert.match(sticky,/stickyCartBarVisibleRoutes = \["\/"\]/);
 assert.match(nav,/aria-label="Customer navigation"/);
 assert.doesNotMatch(nav,/label="Explore"|to="\/search"/);
 assert.match(nav,/getTotal\(\)\.toFixed\(2\)/);
 assert.match(header,/aria-label="Dietary preference"/);
 assert.match(toast,/top:"max\(12px, env\(safe-area-inset-top\)\)"/);
 assert.match(retail,/data-category-count=\{categories.length\}/);
 assert.match(hall,/Your party next/);
 assert.match(css,/\.campaign-content > \* \{ flex-shrink:0; \}/);
 assert.match(css,/data-memory-count="1"/);
 assert.match(route,/bb-premium-home/);
 assert.match(read("../styles/premium-home.css"),/--home-theme-deep/);
 assert.match(read("../styles/customer-navigation.css"),/\.bb-customer-nav/);
 assert.match(nav,/bb-customer-cart-label/);
 assert.doesNotMatch(nav,/bb-store-nav-cart/);
 assert.match(read("../routes/__root.jsx"),/location.pathname !== "\/" && <StickyCartBar/);
});

test("guest catalogue previews do not select or mutate the ordering location",()=>{
 const route=read("../routes/index.jsx");
 const card=read("../components/MenuItemCard.jsx");
 assert.match(route,/const catalogueLocationId = activeLocationId \|\| previewLocation\?\.id/);
 assert.match(route,/menuOptions\(\{ \.\.\.opts, locationId: catalogueLocationId \}\)/);
 assert.match(route,/data-testid="guest-catalogue-notice"/);
 assert.match(card,/if\(onRequestLocation\)\{onRequestLocation\(\);return;\}/);
 assert.match(card,/!onRequestLocation && !preOrderOnly/);
});

test("retail projections never enter the regular food catalogue, even in a shared category",()=>{
 const category={name:"Biscuits"};
 const products=[{name:"Packaged biscuits",category,productType:"RETAIL_PRODUCT"},{name:"Fresh cookies",category,productType:"PREPARED_FOOD"},{name:"Legacy cooked food"}];
 assert.deepEqual(products.filter(isRegularMenuItem).map(item=>item.name),["Fresh cookies","Legacy cooked food"]);
 const route=read("../routes/index.jsx");
 assert.match(route,/\(menu \|\| \[\]\)\.filter\(isRegularMenuItem\)/);
 assert.match(route,/menuItems\.map\(/);
 assert.doesNotMatch(route,/bb-store-desktop-snacks/);
 assert.match(read("../routes/categories.$categoryId.jsx"),/\.filter\(isRegularMenuItem\)/);
});

test("retail motion is driven by each category's AI layers, never by name presets",()=>{
 const component=read("../components/home/HomeMrpProductsSection.jsx");
 const art=read("../components/motion/RetailMotionArt.jsx");
 const css=read("../styles/retail-motion-art.css");
 assert.match(component,/RetailMotionArt/);
 assert.match(component,/motionArtwork/);
 assert.match(component,/IntersectionObserver/);
 assert.doesNotMatch(component,/motionPreset|retail-motion-atlas|data-motion-preset/);
 for(const layer of ["rma-hero","rma-companion--\\$\\{","rma-piece","rma-gloss","rma-shadow"]) assert.match(art,new RegExp(layer));
 for(const frames of ["rma-hero-launch","rma-hero-turn","rma-left-turn","rma-right-turn","rma-sway","rma-piece-burst","rma-piece-toss","rma-piece-bob","rma-left-in","rma-right-in","rma-gloss"]) assert.match(css,new RegExp("@keyframes "+frames));
 assert.match(css,/prefers-reduced-motion: no-preference/);
 assert.match(css,/data-playing="false"/);
});

test("admin menu screens list dishes only; packaged products belong to MRP Product",()=>{
 const dish={id:1,productType:"PREPARED_FOOD"},old={id:2},oreo={id:34,productType:"RETAIL_PRODUCT"};
 assert.deepEqual(menuDishes([dish,oreo,old]),[dish,old]);
 assert.deepEqual(menuDishes(undefined),[]);
});
