import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { meaningfulMemoryText } from "./customerHomePresentation.js";
const read = path => readFileSync(new URL(path,import.meta.url),"utf8");
test("memory captions suppress only editorial placeholders",()=>{
 for(const value of [null,undefined,""," Caption ","Client Nane","CLIENT NAME","description","placeholder"]) assert.equal(meaningfulMemoryText(value),"");
 assert.equal(meaningfulMemoryText(" Family celebration "),"Family celebration");
 assert.equal(meaningfulMemoryText("Client name announcement"),"Client name announcement");
});
test("homepage places discovery, retail and community before the full menu and uses one card design",()=>{
 const route=read("../routes/index.jsx");
 assert.ok(route.indexOf("<HallOfHappinessSection />")>route.indexOf("bb-store-featured"));
 assert.ok(route.indexOf("<HallOfHappinessSection />")<route.indexOf('<main className="bb-store-menu"'));
 assert.match(route,/availableForDiscovery/);
 assert.doesNotMatch(route,/customer-menu-single|customer-home-pair|customer-menu-tablet|customer-menu-desktop|compact horizontal/);
 assert.equal((route.match(/className="customer-menu-rail"/g)||[]).length,2);
 assert.match(route,/className="customer-menu-slide"/);
 assert.match(route,/<MenuItemCard item=\{item\} compact \/>/);
 assert.match(route,/customer-storefront.css/);
 assert.match(route,/CustomerStorefrontHeader/);
 assert.doesNotMatch(route,/<GuestOrderNotice/);
 assert.match(route,/<ImmersiveHomeHero locationId=\{activeLocationId\} showOverlayControls=\{false\}/);
});
test("compact cards preserve product detail and cart actions",()=>{
 const card=read("../components/MenuItemCard.jsx");
 assert.match(card,/addItem\(item\)/);
 assert.match(card,/decreaseItem\(item\)/);
 assert.match(card,/ProductDetailDialog/);
 const css=read("../styles/customer-storefront.css");
 assert.match(css,/--store-card-width:clamp/);
 assert.match(css,/--store-card-height:194px/);
 assert.match(css,/--store-photo-height:88px/);
 assert.match(css,/flex:0 0 var\(--store-card-width\)/);
 assert.doesNotMatch(css,/customer-menu-card-horizontal|customer-home-pair|customer-menu-single/);
});
