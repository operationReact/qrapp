import test from "node:test";
import assert from "node:assert/strict";
import { addUp, autoPrice, feeLines, pricingChange, profitAfterCharges, profitWords, savedPricing, splitPrice } from "./itemPricing.js";

const rates = { gatewayFee: 1.99, gatewayTax: 18, commissionTax: 0 };
const vendor = { ...rates, operatingModel: "OPERATOR_MANAGED", platformFee: 7, revenueShare: 10 };
const own = { ...rates, operatingModel: "SELF_OPERATED", platformFee: 0, revenueShare: 0 };

test("vendor location: the price splits to the last paisa", () => {
  const s = splitPrice("69", "35", 5, vendor);
  assert.deepEqual([s.gst, s.platformFee, s.revenueShare, s.gatewayFee, s.gatewayTax, s.left, s.profit, s.broEarns], [3.29, 4.6, 6.57, 1.37, 0.25, 52.92, 17.92, 11.17]);
});
test("each fee carries its own GST, and the two add up to the total", () => {
  const terms = { ...vendor, commissionTax: 18 }, { lines, total } = feeLines(splitPrice(102, 50, 5, terms), terms);
  assert.deepEqual(lines.map(l => [l.fee, l.tax, Number(l.taxRate.toFixed(2))]), [[6.8, 1.22, 1.26], [9.71, 1.75, 1.8]]);
  assert.deepEqual([total.fee, total.tax, Number(total.taxRate.toFixed(2))], [16.51, 2.97, 3.06]);
  for (let price = 1; price <= 500; price++) {
    const split = splitPrice(price, 1, 5, terms), fees = feeLines(split, terms).lines;
    assert.equal(Math.round((fees[0].tax + fees[1].tax) * 100), Math.round(split.feesTax * 100));
    assert.ok(Math.abs(fees[1].tax - fees[1].fee * 0.18) < 0.0151);
  }
});
test("self-operated location: no fees, and Bro & Bro keeps the profit", () => {
  const s = splitPrice(69, 35, 5, { ...own, platformFee: 7, revenueShare: 10 });
  assert.equal(s.fees, 0);
  assert.deepEqual([s.left, s.profit, s.broEarns], [64.09, 29.09, 29.09]);
});
test("every split adds back up to the price", () => {
  for (const terms of [vendor, own, { ...vendor, commissionTax: 18 }]) for (let price = 1; price <= 400; price += 0.5) {
    const s = splitPrice(price, 10, 5, terms);
    assert.equal(Math.round((s.left + s.gst + s.fees + s.feesTax + s.gateway) * 100), Math.round(price * 100));
  }
});
test("auto price is the lowest whole rupee that gives the profit asked for", () => {
  assert.equal(autoPrice(35, 50, 5, vendor), 69);
  for (const terms of [vendor, own, { ...vendor, commissionTax: 18 }]) for (let cost = 1; cost <= 300; cost += 0.75) for (const percent of [0, 25, 50, 120]) {
    const price = autoPrice(cost, percent, 5, terms), wanted = Math.round(cost * (100 + percent)) / 100;
    assert.ok(splitPrice(price, cost, 5, terms).left >= wanted - 0.005, `${cost} ${percent}`);
    if (price > 1) assert.ok(splitPrice(price - 1, cost, 5, terms).left < wanted + 0.005, `${cost} ${percent} could be lower`);
  }
  assert.ok(autoPrice(35, 50, 5, own) < 69);
  for (const args of [["", 50], [35, ""], [0, 50], [-1, 50], ["x", 50]]) assert.equal(autoPrice(...args, 5, vendor), null);
  assert.equal(autoPrice(35, 50, 5, null), null);
  assert.equal(autoPrice(35, 50, 5, { ...vendor, platformFee: 60, revenueShare: 40 }), null);
});
test("typing a price stops auto pricing; setting a profit starts it; a cost follows whichever is on", () => {
  let form = { price: "80", estimatedCost: "35", targetProfit: "", autoPrice: false };
  form = pricingChange(form, "estimatedCost", "36", 5, vendor); assert.equal(form.price, "80");
  form = pricingChange(form, "estimatedCost", "35", 5, vendor);
  form = pricingChange(form, "targetProfit", "50", 5, vendor); assert.equal(form.price, "69");
  form = pricingChange(form, "price", "60", 5, vendor); assert.deepEqual([form.price, form.autoPrice, form.targetProfit], ["60", false, "50"]);
  form = pricingChange(form, "estimatedCost", "40", 5, vendor); assert.equal(form.price, "60");
  form = pricingChange(form, "targetProfit", "", 5, vendor); assert.deepEqual([form.price, form.autoPrice], ["60", false]);
});
test("a saved dish reopens as auto only while its price still matches", () => {
  const saved = { gstRate: 5, targetProfitPercent: 50 };
  assert.deepEqual(savedPricing({ price: 69, estimatedCost: 35 }, saved, vendor), { targetProfit: "50", autoPrice: true });
  assert.equal(savedPricing({ price: 60, estimatedCost: 35 }, saved, vendor).autoPrice, false);
  assert.deepEqual(savedPricing({ price: 69, estimatedCost: 35 }, { gstRate: 5 }, vendor), { targetProfit: "", autoPrice: false });
});
test("profit is unknown without a cost, and a loss is a loss", () => {
  assert.equal(profitAfterCharges(69, null, 5, vendor), null);
  assert.deepEqual(profitAfterCharges(69, 35, 5, vendor), { amount: 17.92, percent: 51 });
  assert.ok(profitAfterCharges(45, 35, 5, vendor).amount < 0);
  assert.equal(profitAfterCharges(69, 35, 5, null), null);
});
test("the menu shows the profit the owner asked for, not a share of the price", () => {
  // ₹50 to make with 50% profit sells at ₹81. ₹25.24 is 50% of the cost (and 31% of the price, which confused people).
  assert.equal(autoPrice(50, 50, 5, own), 81);
  assert.deepEqual(profitAfterCharges(81, 50, 5, own), { amount: 25.24, percent: 50 });
  assert.equal(profitWords(profitAfterCharges(81, 50, 5, own)), "₹25 profit, 50%");
  assert.equal(profitWords({ amount: -4.6, percent: -9 }), "₹5 loss");
  assert.equal(profitWords(profitAfterCharges(20, 0, 5, own)), "₹19 profit");
  assert.equal(profitWords(null), null);
});
test("earnings add up without paisa drift", () => {
  assert.deepEqual([addUp([{ sales: 0.1, broEarns: 1 }, { sales: 0.2, broEarns: null, gatewayEstimated: true }])].map(t => [t.sales, t.broEarns, t.gatewayEstimated]), [[0.3, 1, true]]);
});
