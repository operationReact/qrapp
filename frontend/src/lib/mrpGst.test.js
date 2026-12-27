import test from "node:test";
import assert from "node:assert/strict";
import { billLines, gstInside, gstinOk, hsnOk, kindOf, matchProduct, mrpGstError, toDo, withoutGst } from "./mrpGst.js";

const shelf = [{ id: 1, name: "Thums Up", pack: "300 ml", gstRate: 40, hsnSac: "2202" }, { id: 2, name: "Bisleri", gstRate: 5, hsnSac: "2201" }, { id: 3, name: "Good Day", gstRate: null, hsnSac: null }];

test("the GST is taken out of a price that includes it", () => {
  assert.deepEqual(withoutGst(40, 40), { sales: 28.57, gst: 11.43 });
  assert.deepEqual(withoutGst(20, 5), { sales: 19.05, gst: 0.95 });
  assert.deepEqual([gstInside(816, 40), gstInside(408, 5), gstInside(100, 0), gstInside(100, "")], ["233.14", "19.43", "0", ""]);
});
test("a shop bill with several rates keeps each item's own GST", () => {
  const { lines, other } = billLines({ total: 1627, items: [{ name: "THUMS UP 300 ML", quantity: 24, amount: 816, gstRate: 40, hsn: "22021010" }, { name: "Bisleri water", quantity: 24, amount: 408 }, { name: "Britannia Good Day", quantity: 20, amount: 360, gstRate: 5 }] }, shelf);
  assert.deepEqual(lines.map(l => [l.productId, l.quantity, l.grossCost, l.gstRate, l.inputTax, l.hsn]), [["1", "24", "816", "40", "233.14", "22021010"], ["2", "24", "408", "5", "19.43", "2201"], ["3", "20", "360", "5", "17.14", ""]]);
  assert.equal(other, "43");
});
test("a distributor bill printed without GST has it added to each line", () => {
  const { lines, other } = billLines({ total: 1224, tax: 252.57, items: [{ name: "Thums Up", quantity: 24, amount: 582.86, gstRate: 40 }, { name: "Bisleri", quantity: 24, amount: 388.57, gstRate: 5 }] }, shelf);
  assert.deepEqual(lines.map(l => [l.grossCost, l.inputTax]), [["816", "233.14"], ["408", "19.43"]]);
  assert.equal(other, "");
});
test("nothing is guessed when the bill doesn't say it", () => {
  const { lines } = billLines({ total: null, items: [{ name: "Mystery", quantity: 1.5, amount: null }] }, shelf);
  assert.deepEqual([lines[0].productId, lines[0].quantity, lines[0].grossCost, lines[0].inputTax, lines[0].gstRate], ["", "", "", "", ""]);
  assert.equal(matchProduct({ name: "Dish soap" }, shelf), null);
});
test("products without a rate are grouped by what they are", () => {
  assert.equal(kindOf({ name: "Apple Soda", categoryName: "Cool drinks" }).rate, 40);
  assert.equal(kindOf({ name: "Bourbon" }).rate, 5);
  assert.deepEqual(toDo([{ name: "Coca-Cola Can", missing: true }, { name: "Bingo", missing: true }, { name: "Comb", missing: true }, { name: "Oreo", missing: false }]).map(g => g.key), ["fizzy", "snack", "other"]);
});
test("server codes become plain words", () => {
  assert.match(mrpGstError({ response: { status: 409, data: { message: "purchase_already_recorded" } } }), /already entered/);
  assert.match(mrpGstError({}), /No connection/);
  assert.deepEqual([hsnOk("2202 10"), hsnOk("22"), gstinOk("36abcde1234f1z5"), gstinOk("36")], [true, false, true, false]);
});
