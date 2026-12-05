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
test("homepage keeps community memories after menu and uses the same rail regardless of category size",()=>{
 const route=read("../routes/index.jsx");
 assert.ok(route.indexOf("<HallOfHappinessSection />")>route.indexOf("</main>"));
 assert.doesNotMatch(route,/customer-menu-single|customer-home-pair|customer-menu-tablet|customer-menu-desktop|compact horizontal/);
 assert.equal((route.match(/className="customer-menu-rail"/g)||[]).length,1);
 assert.match(route,/className="customer-menu-slide"/);
 assert.match(route,/<MenuItemCard item=\{item\} compact \/>/);
 assert.match(route,/customer-home-compact.css/);
});
test("compact cards preserve product detail and cart actions",()=>{
 const card=read("../components/MenuItemCard.jsx");
 assert.match(card,/addItem\(item\)/);
 assert.match(card,/decreaseItem\(item\)/);
 assert.match(card,/ProductDetailDialog/);
 const css=read("../styles/customer-home-compact.css");
 assert.match(css,/--menu-card-width:140px/);
 assert.match(css,/--menu-card-height:196px/);
 assert.match(css,/--menu-image-height:84px/);
 assert.match(css,/flex:0 0 var\(--menu-card-width\)/);
 assert.doesNotMatch(css,/customer-menu-card-horizontal|customer-home-pair|customer-menu-single/);
});
