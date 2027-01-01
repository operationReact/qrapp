import test from "node:test";
import assert from "node:assert/strict";
import { addUp, autoPrice, feeLines, isOurs, isVendor, lowestPrice, neatPrice, pricingChange, profitAfterCharges, profitToSave, profitWords, savedPricing, shareProblem, shareToSave, splitPrice, usualShare, withShare } from "./itemPricing.js";

const rates = { gatewayFee: 1.99, gatewayTax: 18, commissionTax: 0 };
const vendor = { ...rates, operatingModel: "OPERATOR_MANAGED", platformFee: 7, revenueShare: 10 };
const own = { ...rates, operatingModel: "SELF_OPERATED", platformFee: 0, revenueShare: 0 }; // A food court of our own, with the share set to 0.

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
test("Bro & Bro as the operator: the same share and the same price as any other operator", () => {
  const ours = { ...vendor, operatingModel: "SELF_OPERATED" };
  assert.deepEqual([isVendor(ours), isOurs(ours), isOurs(vendor), isVendor(null), usualShare(ours)], [true, true, false, false, 17]);
  assert.deepEqual(splitPrice(69, 35, 5, ours, 50), splitPrice(69, 35, 5, vendor, 50));
  for (const share of [undefined, "0", "25"]) assert.equal(autoPrice(35, 50, 5, withShare(ours, share)), autoPrice(35, 50, 5, withShare(vendor, share)));
});
test("every split adds back up to the price", () => {
  for (const terms of [vendor, own, { ...vendor, commissionTax: 18 }]) for (let price = 1; price <= 400; price += 0.5) {
    const s = splitPrice(price, 10, 5, terms);
    assert.equal(Math.round((s.left + s.gst + s.fees + s.feesTax + s.gateway) * 100), Math.round(price * 100));
  }
});
test("the lowest price is the smallest whole rupee that gives the profit asked for", () => {
  assert.equal(lowestPrice(35, 50, 5, vendor), 69);
  for (const terms of [vendor, own, { ...vendor, commissionTax: 18 }]) for (let cost = 1; cost <= 300; cost += 0.75) for (const percent of [0, 25, 50, 120]) {
    const price = lowestPrice(cost, percent, 5, terms), wanted = Math.round(cost * (100 + percent)) / 100;
    assert.ok(splitPrice(price, cost, 5, terms).left >= wanted - 0.005, `${cost} ${percent}`);
    if (price > 1) assert.ok(splitPrice(price - 1, cost, 5, terms).left < wanted + 0.005, `${cost} ${percent} could be lower`);
  }
  assert.ok(lowestPrice(35, 50, 5, own) < 69);
  for (const args of [["", 50], [35, ""], [0, 50], [-1, 50], ["x", 50]]) assert.equal(autoPrice(...args, 5, vendor), null);
  assert.equal(autoPrice(35, 50, 5, null), null);
  assert.equal(autoPrice(35, 50, 5, { ...vendor, platformFee: 60, revenueShare: 40 }), null);
});
test("the selling price ends in 0, 5 or 9, whichever is nearest, and never loses money", () => {
  for (const [from, to] of [[81, 80], [82, 80], [83, 85], [84, 85], [86, 85], [87, 89], [88, 89], [89, 89], [90, 90], [1, 5]]) assert.equal(neatPrice(from), to, `from ${from}`);
  assert.equal(neatPrice(82, 81), 85);
  // The same sums are checked on the server in ItemPriceTest.java.
  const taxed = { ...vendor, commissionTax: 18 };
  for (const [cost, percent, atOperator, atOwn] of [[50, 50, 100, 80], [35, 50, 70, 59], [20, 40, 39, 30], [80, 60, 175, 139], [10, 0, 15, 15], [8, 20, 15, 10], [120, 35, 220, 175]])
    assert.deepEqual([autoPrice(cost, percent, 5, taxed), autoPrice(cost, percent, 5, own)], [atOperator, atOwn], `${cost} at ${percent}%`);
  for (const terms of [taxed, own]) for (let cost = 1; cost <= 300; cost += 0.75) for (const percent of [0, 5, 50, 120]) {
    const price = autoPrice(cost, percent, 5, terms);
    assert.ok([0, 5, 9].includes(price % 10)); assert.ok(splitPrice(price, cost, 5, terms).left >= cost, `${cost} ${percent}`);
  }
});
test("typing a price stops auto pricing; setting a profit starts it", () => {
  let form = { price: "80", estimatedCost: "35", targetProfit: "", autoPrice: false };
  form = pricingChange(form, "estimatedCost", "36", 5, vendor); assert.equal(form.price, "80");
  form = pricingChange(form, "estimatedCost", "35", 5, vendor);
  form = pricingChange(form, "targetProfit", "50", 5, vendor); assert.equal(form.price, "69");
  form = pricingChange(form, "price", "60", 5, vendor); assert.deepEqual([form.price, form.autoPrice], ["60", false]);
  form = pricingChange(form, "targetProfit", "", 5, vendor); assert.deepEqual([form.price, form.autoPrice], ["60", false]);
});
test("the operator's profit is what was agreed, at our own food courts too", () => {
  const terms = { ...vendor, commissionTax: 18 };
  let form = { price: "100", estimatedCost: "50", targetProfit: "50", autoPrice: true };
  for (const price of ["92", "60", "", "150"]) { form = pricingChange(form, "price", price, 5, terms); assert.equal(form.targetProfit, "50"); }
  form = pricingChange(form, "estimatedCost", "40", 5, terms); assert.deepEqual([form.price, form.targetProfit], ["150", "50"]);
  assert.deepEqual(savedPricing({ price: 92, estimatedCost: 50 }, { gstRate: 5, targetProfitPercent: 50 }, terms), { targetProfit: "50", autoPrice: false });
  for (const price of ["92", "50", ""]) assert.equal(pricingChange({ price: "80", estimatedCost: "50", targetProfit: "50", autoPrice: true }, "price", price, 5, own).targetProfit, "50");
  // A dish priced before our share was counted keeps its price until somebody changes it.
  assert.deepEqual(savedPricing({ price: 80, estimatedCost: 50 }, { gstRate: 5, targetProfitPercent: 50 }, { ...terms, operatingModel: "SELF_OPERATED" }), { targetProfit: "50", autoPrice: false });
  assert.deepEqual(savedPricing({ price: 92, estimatedCost: null }, { gstRate: 5, targetProfitPercent: 50 }, terms), { targetProfit: "50", autoPrice: false });
  assert.equal(pricingChange({ price: "9", estimatedCost: "5", targetProfit: "50" }, "price", "10", 5, null).targetProfit, "50");
  assert.deepEqual(["50", "", "0", "1001", "x"].map(profitToSave), [50, null, 0, null, null]);
});
test("a saved dish reopens as auto only while its price still matches", () => {
  const saved = { gstRate: 5, targetProfitPercent: 50 };
  assert.deepEqual(savedPricing({ price: 69, estimatedCost: 35 }, saved, vendor), { targetProfit: "50", autoPrice: true });
  assert.equal(savedPricing({ price: 60, estimatedCost: 35 }, saved, vendor).autoPrice, false);
  assert.deepEqual(savedPricing({ price: 69, estimatedCost: 35 }, { gstRate: 5 }, vendor), { targetProfit: "51", autoPrice: false });
});
test("profit is unknown without a cost, and a loss is a loss", () => {
  assert.equal(profitAfterCharges(69, null, 5, vendor), null);
  assert.deepEqual(profitAfterCharges(69, 35, 5, vendor), { amount: 17.92, percent: 51 });
  assert.ok(profitAfterCharges(45, 35, 5, vendor).amount < 0);
  assert.equal(profitAfterCharges(69, 35, 5, null), null);
});
test("the menu shows the profit the owner asked for, not a share of the price", () => {
  // ₹50 to make with 50% profit needs ₹81. ₹25.24 is 50% of the cost (and 31% of the price, which confused people).
  assert.equal(lowestPrice(50, 50, 5, own), 81);
  assert.deepEqual(profitAfterCharges(81, 50, 5, own), { amount: 25.24, percent: 50 });
  assert.equal(profitWords(profitAfterCharges(81, 50, 5, own)), "₹25 profit, 50% of cost");
  assert.equal(profitWords({ amount: -4.6, percent: -9 }), "₹5 loss");
  assert.equal(profitWords(profitAfterCharges(20, 0, 5, own)), "₹19 profit");
  assert.equal(profitWords(null), null);
});
test("earnings add up without paisa drift", () => {
  assert.deepEqual([addUp([{ sales: 0.1, broEarns: 1 }, { sales: 0.2, broEarns: null, gatewayEstimated: true }])].map(t => [t.sales, t.broEarns, t.gatewayEstimated]), [[0.3, 1, true]]);
});

test("our share of one item moves its price, and never what the operator is paid", () => {
  const terms = { ...vendor, commissionTax: 18 };
  // The same prices as ItemPriceTest.java.
  for (const [share, price] of [[0, 45], [5, 45], [17, 55], [20, 59], [25, 60], [40, 85], [60, 159]]) assert.equal(autoPrice(20, 100, 5, withShare(terms, share)), price, `${share}%`);
  let form = { price: "55", estimatedCost: "20", targetProfit: "100", autoPrice: true };
  form = pricingChange(form, "share", "20", 5, terms); assert.deepEqual([form.price, form.share, form.autoPrice], ["59", "20", true]);
  const split = splitPrice(form.price, form.estimatedCost, 5, withShare(terms, form.share), form.targetProfit);
  assert.deepEqual([split.platformFee, split.revenueShare, split.fees, split.feesTax, split.gst, split.profit], [3.93, 7.3, 11.23, 2.02, 2.81, 20]);
  assert.equal(Number((split.cost + split.profit + split.fees + split.feesTax + split.gst + split.gateway + split.extra).toFixed(2)), 59);
  form = pricingChange(form, "price", "70", 5, terms); form = pricingChange(form, "share", "", 5, terms); assert.equal(form.price, "55", "Blank is the usual share, and the price follows again");
  assert.deepEqual([withShare(terms, "5").platformFee, withShare(terms, "5").revenueShare, withShare(own, "20").revenueShare, usualShare(terms), usualShare(own)], [5, 0, 20, 17, 0]);
  assert.deepEqual(["17", "", undefined, "25", "17.5"].map(share => shareToSave(share, terms)), [null, null, null, 25, 17.5]); assert.equal(shareToSave("25", own), 25);
  assert.deepEqual(savedPricing({ price: 59, estimatedCost: 20 }, { gstRate: 5, targetProfitPercent: 100, sharePercent: 20 }, terms), { targetProfit: "100", autoPrice: true, share: "20" });
  assert.ok(shareProblem("61")); assert.equal(shareProblem("60"), null);
});
