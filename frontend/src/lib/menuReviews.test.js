import test from "node:test";
import assert from "node:assert/strict";
import { movedNumbers, operatorPaid, pricingForm, readNumbers, sheetStatus, sheetSummary, reviewsAt, toDecide, deleteWords, statusText, sliderEnd } from "./menuReviews.js";
import { pricingChange, splitPrice } from "./itemPricing.js";

const terms = { operatingModel: "OPERATOR_MANAGED", platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18 };
const item = { cost: 50, profitPercent: 50, sellingPrice: null, gstRate: 5 };

test("an item opens with the operator's numbers and a price worked out from them", () => {
  assert.deepEqual(pricingForm(item, terms), { price: "100", estimatedCost: "50", targetProfit: "50", autoPrice: true });
  assert.equal(pricingForm({ ...item, sellingPrice: 110 }, terms).price, "110");
});
test("we may set any price without asking; a new cost or profit needs the operator", () => {
  const form = pricingForm(item, terms);
  assert.equal(movedNumbers(pricingChange(form, "price", "89", 5, terms), item), false);
  assert.equal(movedNumbers(pricingChange(form, "targetProfit", "40", 5, terms), item), true);
  assert.equal(movedNumbers(pricingChange(form, "estimatedCost", "45", 5, terms), item), true);
  assert.equal(movedNumbers({ ...form, targetProfit: "" }, item), true);
});
test("the operator is paid the same whatever the price, and we carry the difference", () => {
  assert.equal(operatorPaid(50, 50), 75); assert.equal(operatorPaid("", 50), null);
  for (const price of [60, 89, 100, 102, 150]) {
    const split = splitPrice(price, 50, 5, terms, 50);
    assert.equal(split.profit, 25);
    assert.equal(Math.round((split.cost + split.profit + split.fees + split.feesTax + split.gst + split.gateway + split.extra) * 100), price * 100);
  }
  assert.equal(splitPrice(100, 50, 5, terms, 50).broEarns, 14.98);
  assert.ok(splitPrice(60, 50, 5, terms, 50).broEarns < 0);
});
test("a sheet shows what it still needs", () => {
  assert.equal(sheetStatus({ waiting: 1, asked: 2, approved: 3, rejected: 0 }), "WAITING");
  assert.equal(sheetStatus({ waiting: 0, asked: 2, approved: 3, rejected: 0 }), "ASKED");
  assert.equal(sheetStatus({ waiting: 0, asked: 0, approved: 0, rejected: 1 }), "REJECTED");
  assert.equal(sheetSummary({ waiting: 1, asked: 0, approved: 3, rejected: 0 }), "1 to decide, 3 approved");
});
test("missing or impossible numbers are explained", () => {
  assert.match(readNumbers("", "50").problem, /costs/); assert.match(readNumbers("50", "").problem, /profit/); assert.match(readNumbers("50", "1001").problem, /profit/);
  assert.deepEqual(readNumbers("50.5", "0").numbers, { cost: 50.5, profitPercent: 0 });
});

test("a whole menu is sent at once: only what changed, and only when both numbers are right", async () => {
  const { askRows, askNumbers } = await import("./menuReviews.js");
  const items = [{ id: 1, name: "Idli", category: { name: "Tiffin" }, estimatedCost: 20 }, { id: 2, name: "Dosa", category: { name: "Tiffin" }, estimatedCost: null }, { id: 3, name: "Vada", category: { name: "Tiffin" }, estimatedCost: 10 }];
  const profitOf = id => (id === 2 ? null : 50);
  assert.deepEqual(askNumbers(items[1], null), { cost: "", profit: "" });
  assert.deepEqual(askRows(items, profitOf, { 1: { cost: "20.00" }, 2: { cost: "15" }, 3: { profit: "60" } }), { rows: [{ name: "Vada", categoryName: "Tiffin", cost: 10, profitPercent: 60 }], wrong: [2] });
});

test("a chosen location shows only its own menus", () => {
  const sheets = [{ id: 1, locationId: 1, waiting: 12 }, { id: 2, locationId: 2, waiting: "3" }];
  assert.deepEqual(reviewsAt(sheets, "2").map(({ id }) => id), [2]);
  assert.deepEqual(reviewsAt(sheets, 3), []);
  assert.equal(toDecide(reviewsAt(sheets, null)), 15);
});

test("deleting says what happens to the menu", () => {
  const live = { name: "Idli", status: "APPROVED", priceNow: 55 }, sent = { name: "Dosa", status: "WAITING" }, change = { name: "Vada", status: "ASKED", onMenu: true };
  assert.match(deleteWords([live], "the operator").text, /comes off the menu/);
  assert.equal(deleteWords([sent], "Bro & Bro").text, "It's removed for you and for Bro & Bro.");
  assert.match(deleteWords([change], "Bro & Bro").text, /stays on sale/);
  assert.match(deleteWords([live, sent], "the operator").text, /1 of them also comes off/); assert.match(deleteWords([live, live], "x").text, /They also come off/);
  assert.equal(statusText(live), "On the menu"); assert.equal(statusText({ status: "APPROVED", onMenu: false }, true), "Approved"); assert.equal(statusText(change, true), "Needs your answer");
  assert.equal(sliderEnd("", 100), 100); assert.equal(sliderEnd(95, 100), 200);
});
