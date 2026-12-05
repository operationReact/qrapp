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
test("homepage puts menu before memories and handles small categories without sparse sliders",()=>{
 const route=read("../routes/index.jsx");
 assert.ok(route.indexOf("<HallOfHappinessSection />")>route.indexOf("</main>"));
 assert.match(route,/items.length === 1/);
 assert.match(route,/compact horizontal/);
 assert.match(route,/items.length === 2/);
 assert.match(route,/customer-home-pair/);
 assert.match(route,/customer-home-compact.css/);
});
test("compact cards preserve product detail and cart actions",()=>{
 const card=read("../components/MenuItemCard.jsx");
 assert.match(card,/customer-menu-card-horizontal/);
 assert.match(card,/addItem\(item\)/);
 assert.match(card,/decreaseItem\(item\)/);
 assert.match(card,/ProductDetailDialog/);
 const css=read("../styles/customer-home-compact.css");
 assert.match(css,/grid-template-columns:minmax\(86px,30%\) minmax\(0,1fr\)/);
});
