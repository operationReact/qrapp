import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homeCategoryPresentation } from "./homeCategoryPresentation.js";

test("approved editorial names are presentation only", () => {
  for (const [name,title,icon] of [
    ["Breakfast Specials","Breakfast Favourites","breakfast"],
    ["Lunch Meals","The Lunch Table","lunch"],
    ["Sandwiches","The Sandwich Bar","sandwich"],
    ["Maggi Corner","Maggi Corner","noodles"],
    ["Dosa Corner","The Dosa Kitchen","south-indian"],
    ["Beverages","Refreshments","beverage"],
    ["Desserts","Sweet Treats","dessert"],
  ]) {
    const result=homeCategoryPresentation(name);
    assert.equal(result.title,title);
    assert.equal(result.icon,icon);
    assert.ok(result.subtitle);
  }
  assert.equal(homeCategoryPresentation("  BREAKFAST SPECIALS ").title,"Breakfast Favourites");
});
test("custom and unfamiliar category names remain unchanged", () => {
  assert.deepEqual(homeCategoryPresentation("  Corporate Chef Selection  "),{title:"Corporate Chef Selection",subtitle:"",icon:"generic-food",tone:"neutral"});
  assert.equal(homeCategoryPresentation("Seasonal Sandwiches").title,"Seasonal Sandwiches");
  assert.equal(homeCategoryPresentation("Seasonal Sandwiches").icon,"sandwich");
});
test("home retains original category anchors, actual category IDs and existing product rails", () => {
  const route=readFileSync(new URL("../routes/index.jsx",import.meta.url),"utf8");
  const heading=readFileSync(new URL("../components/home/HomeCategoryHeading.jsx",import.meta.url),"utf8");
  assert.match(route,/id=\{encodeURIComponent\(catName\)\}/);
  assert.match(route,/categoryId=\{activeLocationId && items.length > 1 \? items\[0\]\?\.category\?\.id : undefined\}/);
  assert.match(route,/aria-label=\{\`\$\{catName\} products\`\}/);
  assert.doesNotMatch(route,/bb-menu-count/);
  assert.match(heading,/to=\{\`\/categories\/\$\{categoryId\}\`\}/);
});
