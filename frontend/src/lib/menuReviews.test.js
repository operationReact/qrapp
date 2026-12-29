import test from "node:test";
import assert from "node:assert/strict";
import { isChanged, operatorGets, priceOf, pricingForm, suggestionFrom } from "./menuReviews.js";
import { pricingChange } from "./itemPricing.js";

const terms = { operatingModel: "OPERATOR_MANAGED", platformFee: 7, revenueShare: 10, gatewayFee: 1.99, gatewayTax: 18, commissionTax: 18 };
const item = { cost: 50, profitPercent: 50, suggestedCost: null, suggestedProfitPercent: null, sellingPrice: null, note: null, gstRate: 5 };

test("an item opens with the operator's numbers and a price worked out from them", () => {
  assert.deepEqual(pricingForm(item, terms), { price: "100", estimatedCost: "50", targetProfit: "50", autoPrice: true });
  assert.equal(operatorGets(50, 50), 75);
  assert.equal(isChanged(item), false);
});
test("our suggestion takes over, and what they sent can be brought back", () => {
  const ours = { ...item, suggestedProfitPercent: 40 };
  assert.equal(priceOf(ours, terms), 95); assert.equal(isChanged(ours), true);
  assert.equal(pricingForm(ours, terms, true).targetProfit, "50");
  const byHand = { ...item, sellingPrice: 110 };
  assert.deepEqual([pricingForm(byHand, terms).price, pricingForm(byHand, terms).autoPrice, isChanged(byHand)], ["110", false, false]);
  assert.equal(isChanged({ ...item, note: "What size?" }), true);
});
test("a price set by hand is kept, and a worked-out one is left to the server", () => {
  const form = pricingForm(item, terms);
  assert.deepEqual(suggestionFrom(pricingChange(form, "targetProfit", "40", 5, terms), " Too high ").suggestion, { cost: 50, profitPercent: 40, sellingPrice: null, note: "Too high" });
  assert.equal(suggestionFrom(pricingChange(form, "price", "110", 5, terms), "").suggestion.sellingPrice, 110);
});
test("a loss or a missing number is explained, not saved", () => {
  const form = pricingForm(item, terms);
  assert.match(suggestionFrom(pricingChange(form, "price", "50", 5, terms), "").problem, /loses money/);
  assert.match(suggestionFrom({ ...form, estimatedCost: "" }, "").problem, /costs/);
  assert.match(suggestionFrom({ ...form, price: "" }, "").problem, /selling price/);
});
