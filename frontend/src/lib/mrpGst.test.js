import test from "node:test";
import assert from "node:assert/strict";
import { COMPANY, OPERATOR, OWN, costEach, followSale, gstinOk, hsnOk, kindOf, matchProduct, percentOk, stockLines, toDo, withoutGst } from "./mrpGst.js";

const cola = { quantity: 24, mrp: 40, buyPrice: 34, gstRate: 40 }, rates = { share: 5, commissionTax: 18, tcsPercent: 0.5, gatewayFee: 1.99, gatewayTax: 18 };
const adds = result => Math.round(result.settlement.reduce((sum, line) => sum + line.amount, 0) * 100) / 100;

test("an operator's 24 colas settle to the paisa, as the server does", () => {
  const r = followSale(cola, OPERATOR, rates, "Spicy Kitchen");
  assert.deepEqual([r.collected, r.sales, r.gst, r.share, r.shareTax, r.tcs, r.gateway, r.payout], [960, 685.71, 274.29, 34.29, 6.17, 3.43, 22.54, 893.57]);
  assert.equal(adds(r), r.settlementTotal); assert.equal(r.gstToPay, 41.15); assert.equal(r.gstOwner, "Spicy Kitchen"); assert.equal(r.companyGst, 6.17);
});
test("at our own counter the bill's GST comes off the sale's GST", () => {
  const r = followSale(cola, OWN, rates);
  assert.deepEqual([r.bought.sales, r.bought.gst, r.gstToPay, r.share, r.tcs], [582.86, 233.14, 41.15, 0, 0]);
  assert.equal(r.settlementTotal, 80.31); assert.equal(adds(r), 80.31);
});
test("our stock at an operator's counter pays only their fee", () => {
  const r = followSale(cola, COMPANY, rates, "Spicy Kitchen");
  assert.equal(r.payout, 34.29); assert.equal(r.settlementTotal, 46.02); assert.equal(adds(r), 46.02); assert.equal(r.gstOwner, "Bro & Bro");
});
test("nothing is shown for an empty or impossible batch", () => {
  assert.equal(followSale({ ...cola, quantity: "" }, OWN, rates), null); assert.equal(followSale(cola, null, rates), null);
  assert.deepEqual(withoutGst(20, 0), { sales: 20, gst: 0 });
});
test("rates are suggested only for products it recognises", () => {
  const rate = (name, categoryName) => kindOf({ name, categoryName })?.rate ?? null;
  assert.deepEqual([rate("Thums Up"), rate("Bisleri 1 litre"), rate("Maaza"), rate("Dark Fantasy"), rate("Lay's Classic"), rate("Dairy Milk")], [40, 5, 5, 5, 5, 5]);
  assert.equal(rate("Appy Fizz"), 40); assert.equal(rate("House drink", "Cool Drinks"), 40); assert.equal(rate("Soap"), null); assert.equal(rate("Soda"), null);
  const groups = toDo([{ name: "Soap", missing: true }, { name: "Coke", missing: true }, { name: "Pepsi", missing: true }, { name: "Sprite", missing: false }]);
  assert.deepEqual(groups.map(g => [g.key, g.products.length]), [["fizzy", 2], ["other", 1]]);
});
test("numbers from the bill are checked", () => {
  assert.ok(gstinOk("36 aaaaa1111a1z1")); assert.ok(!gstinOk("36AAAA")); assert.ok(hsnOk("2202 10")); assert.ok(!hsnOk("22021"));
  assert.ok(percentOk("4.5")); for (const bad of ["", "-1", "101", "1.234"]) assert.ok(!percentOk(bad), bad);
});
const shelf = [{ id: 1, name: "Coca Cola", variantIdentity: "300 ml" }, { id: 2, name: "Coca Cola", variantIdentity: "750 ml" }, { id: 3, name: "Bisleri", variantIdentity: "DEFAULT" }];
test("bill lines find their product, or none", () => {
  assert.equal(matchProduct({ name: "COCA COLA 300ML PET" }, shelf).id, 1); assert.equal(matchProduct({ name: "Coca Cola 750 ml" }, shelf).id, 2);
  assert.equal(matchProduct({ name: "Tissue roll" }, shelf), null);
});
test("cost leaves out only GST that is claimed", () => {
  const items = [{ name: "Coca Cola 300 ml", quantity: "24", unit: "pc", amount: "582.86" }];
  assert.equal(costEach(stockLines({ items, amount: "816", tax: "233.14", credit: true }, shelf)[0]), 24.29);
  assert.equal(costEach(stockLines({ items, amount: "816", tax: "233.14", credit: false }, shelf)[0]), 34);
  // A case holds many pieces, so the count is asked for instead of guessed.
  assert.equal(stockLines({ items: [{ ...items[0], unit: "case" }], amount: "816" }, shelf)[0].quantity, "");
});
