import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mealPeriod, prioritizeForPeriod, foodIllustration, productArtwork, categoryShortLabel } from "./storefrontExperience.js";
test("food court time uses Indian local time, including day boundaries",()=>{
 const day="2026-12-06T";
 for(const [time,key] of [["01:29:00Z","evening"],["01:30:00Z","breakfast"],["05:30:00Z","lunch"],["09:30:00Z","snacks"],["13:30:00Z","evening"]])assert.equal(mealPeriod(new Date(day+time)).key,key);
});
test("time-aware suggestions reorder only supplied menu items",()=>{
 const items=[{id:1,name:"Tea"},{id:2,name:"Lunch Meal"},{id:3,name:"Oat Meal",category:{name:"Breakfast Specials"}}];
 assert.deepEqual(prioritizeForPeriod(items,mealPeriod(new Date("2026-12-06T02:00:00Z"))).map(x=>x.id),[3,1,2]);
 assert.deepEqual(items.map(x=>x.id),[1,2,3]);
 assert.deepEqual(prioritizeForPeriod([],mealPeriod()),[]);
});
test("missing photos use category-specific illustrations, not fake photographs",()=>{
 for(const [name,key] of [["Oreo Vanilla Creme","bakery"],["Apple Milk Shake","milkshake"],["Fried Maggi","noodles"],["Coca-Cola Can","beverage"],["Palak Pakoda","snacks"],["Veg Cheese Sandwich","sandwich"]])assert.equal(foodIllustration({name}),key);
 assert.equal(foodIllustration({name:"Unknown product"}),"generic-food");
});
test("storefront motion is scoped, reduced-motion aware, and only follows successful cart adds",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const card=read("../components/MenuItemCard.jsx"),home=read("../routes/index.jsx"),css=read("../styles/storefront-experience.css");
 assert.match(card,/if\(storefront && result\?\.ok\) animateCartFlight/);
 assert.match(card,/prefers-reduced-motion: reduce/);
 assert.match(card,/data-food-kind=\{illustration\}/);
 assert.match(home,/IntersectionObserver/);
 assert.match(home,/observer\.disconnect\(\)/);
 assert.match(home,/prioritizeForPeriod/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/:not\(\[data-animation="NONE"\]\)/);
});

import { artworkDataUri } from "./storefrontArtwork.js";
test("distinct, local, transparent-about-source representative artwork",()=>{
 const names=[["Cream Bun","cream-bun"],["Dil Kish","dil-kish"],["Dil Pasand","dil-pasand"],["Protein Bhara Kebab (4pcs)","kebab"],["Chapathi Combo","chapathi"],["Mini Thali","thali"],["Pasta","pasta"],["Fried Maggi","noodles"],["Oreo Vanilla Creme","cookies"]];
 const data=names.map(([name,key])=>{assert.equal(productArtwork({name}),key);const src=artworkDataUri(key);assert(src?.startsWith("data:image/svg+xml,"));assert.match(decodeURIComponent(src),/<svg[^>]+viewBox="0 0 240 140"/);return src;});
 assert.equal(new Set(data).size,names.length);
 assert.equal(productArtwork({name:"Unknown"}),null);
 assert.equal(artworkDataUri("unknown"),null);
 assert.equal(categoryShortLabel("Evening Quick Snack Bites"),"Quick bites");
});
