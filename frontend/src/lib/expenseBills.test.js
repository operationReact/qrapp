import test from "node:test";
import assert from "node:assert/strict";
import { approvalBody, claimsGst, billError, billForm, comparisonRange, comparisonText, editItem, fileProblem, groupByDate, itemForm, itemsCheck, lineText, missingField, monthRange, periodLabel, periodRange, priceChange, quantityText, readError, shiftMonth } from "./expenseBills.js";

const bill = { vendorName: "Balaji", totalAmount: 1240, billDate: "2026-12-20", category: "INGREDIENTS", summary: "Rice", billNumber: null };

test("a fully read bill is ready to approve as it is", () => {
  assert.equal(missingField(billForm(bill), "2026-12-22"), null);
  assert.deepEqual(approvalBody(billForm(bill)), { vendorName: "Balaji", amount: "1240", billDate: "2026-12-20", category: "INGREDIENTS", summary: "Rice", billNumber: "", items: [] });
});
test("GST on a stock bill is claimed when our number is on it, or when someone says so", () => {
  const stock = billForm({ ...bill, category: "MRP_STOCK", totalAmount: 816, taxAmount: 233.14 }), buyer = { gstin: "36ABCDE1234F1Z5" };
  assert.equal(claimsGst(stock, { buyerGstin: buyer.gstin }, buyer), true); assert.equal(claimsGst(stock, { buyerGstin: null }, buyer), false);
  assert.equal(claimsGst({ ...stock, gstCredit: true }, {}, buyer), true); assert.equal(claimsGst({ ...stock, tax: "" }, { buyerGstin: buyer.gstin }, buyer), false);
  assert.equal(claimsGst({ ...stock, category: "INGREDIENTS", gstCredit: true }, {}, buyer), false);
  assert.deepEqual([approvalBody(stock, true).taxAmount, approvalBody(stock, true).gstCredit], ["233.14", true]);
  assert.match(missingField({ ...stock, tax: "900" }, "2026-12-22"), /GST/);
});
test("missing or impossible details stop approval", () => {
  const check = change => missingField({ ...billForm(bill), ...change }, "2026-12-22");
  assert.match(check({ amount: "" }), /total/);
  assert.match(check({ amount: "0" }), /total/);
  assert.match(check({ amount: "10.005" }), /total/);
  assert.match(check({ billDate: "2026-12-23" }), /future/);
  assert.match(check({ category: "" }), /category/);
  assert.match(check({ vendorName: " ", summary: "" }), /supplier/);
  assert.equal(check({ vendorName: "" }), null);
});
test("only photos and reasonably sized PDFs are sent", () => {
  assert.equal(fileProblem({ name: "a.jpg", type: "image/jpeg", size: 2e7 }), null);
  assert.equal(fileProblem({ name: "a.PDF", type: "", size: 1000 }), null);
  assert.match(fileProblem({ name: "a.pdf", type: "application/pdf", size: 9e6 }), /8 MB/);
  assert.ok(fileProblem({ name: "a.xlsx", type: "application/x", size: 10 }));
});
test("problems are explained in plain words", () => {
  assert.match(billError({ response: { status: 409, data: { message: "bill_already_uploaded" } } }, "x"), /already uploaded/);
  assert.equal(billError({ response: { status: 500, data: {} } }, "Try again."), "Try again.");
  assert.match(billError({ isAxiosError: true }, "x"), /connection/);
  assert.match(readError("not_a_bill"), /doesn't look like a bill/);
});
test("items are edited, checked against the total and sent as separate records", () => {
  const form = billForm({ ...bill, totalAmount: 90, items: [{ name: "Apples", quantity: 2, unit: "kg", rate: 35, amount: 70 }, { name: "Bananas", quantity: 2, unit: "dozen", rate: 10, amount: 20 }] });
  assert.deepEqual(itemsCheck(form), { sum: 90, matches: true });
  form.items[0] = editItem(form.items[0], "quantity", "3");
  assert.equal(form.items[0].amount, "105");
  assert.equal(itemsCheck(form).matches, false);
  assert.equal(itemsCheck({ ...form, amount: "130" }, 5).matches, true);
  form.items.push(itemForm());
  const body = approvalBody(form);
  assert.equal(body.items.length, 2);
  assert.deepEqual(body.items[0], { name: "Apples", quantity: "3", unit: "kg", rate: "35", amount: "105" });
  form.items[2].amount = "5";
  assert.match(missingField(form, "2026-12-22"), /needs a name/);
  assert.match(missingField({ ...form, items: [{ ...itemForm({ name: "Tea" }), amount: "-1" }] }, "2026-12-22"), /Tea/);
});
test("periods cover whole months and never pass today", () => {
  assert.deepEqual(periodRange("month", "2026-12-22"), { from: "2026-12-01", to: "2026-12-22" });
  assert.deepEqual(periodRange("last", "2027-01-05"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(periodRange("quarter", "2027-01-05"), { from: "2026-11-01", to: "2027-01-05" });
  assert.deepEqual(monthRange("2022-02-12", "2026-12-22"), { from: "2022-02-01", to: "2022-02-28" });
  assert.equal(monthRange("2026-12-02", "2026-12-22").to, "2026-12-22");
});
test("prices, quantities and days read naturally", () => {
  assert.equal(priceChange({ lastRate: 40, previousRate: 35 }), 14);
  assert.equal(priceChange({ lastRate: 40, previousRate: 40 }), null);
  assert.equal(priceChange({ lastRate: 40, previousRate: null }), null);
  assert.equal(quantityText("2.500", "kg"), "2.5 kg");
  assert.deepEqual(groupByDate([{ expenseDate: "a", id: 1 }, { expenseDate: "a", id: 2 }, { expenseDate: "b", id: 3 }]).map(g => g.rows.length), [2, 1]);
});
test("weights and prices read the way people say them", () => {
  assert.equal(lineText({ quantity: 0.5, unit: "kg", rate: 65 }), "500 g at ₹65/kg");
  assert.equal(lineText({ quantity: "2", unit: "dozen", rate: "11.5" }), "2 dozen at ₹11.50/dozen");
  assert.equal(lineText({ quantity: null, unit: null, rate: null }), "");
});
test("the period on screen always has a name and neighbours", () => {
  const t = "2026-12-22";
  assert.equal(periodLabel({ from: "2022-12-01", to: "2022-12-31" }), "December 2022");
  assert.equal(periodLabel({ from: "2026-10-01", to: t }), "1 Oct to 22 Dec 2026");
  assert.deepEqual(shiftMonth({ from: "2026-12-01", to: t }, -1, t), { from: "2026-11-01", to: "2026-11-30" });
  assert.equal(shiftMonth({ from: "2026-12-01", to: t }, 1, t), null);
});
test("a running month is compared with the same days of the month before", () => {
  const now = comparisonRange({ from: "2026-12-01", to: "2026-12-22" }, "2026-12-22");
  assert.equal(now.from + now.to, "2026-11-012026-11-22");
  assert.equal(comparisonText(1500, 1000, now), "₹500 more than by this day in November");
  const past = comparisonRange({ from: "2026-03-01", to: "2026-03-31" }, "2026-12-22");
  assert.equal(past.to, "2026-02-28");
  assert.equal(comparisonText(900, 1000, past), "₹100 less than in February");
  assert.equal(comparisonRange({ from: "2026-03-30", to: "2026-03-30" }, "2026-03-30"), null);
  assert.equal(comparisonRange({ from: "2026-03-01", to: "2026-03-30" }, "2026-03-30").to, "2026-02-28");
  assert.equal(comparisonText(900, 0, past), "");
});
