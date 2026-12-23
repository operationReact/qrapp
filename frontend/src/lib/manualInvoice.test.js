import test from "node:test";
import assert from "node:assert/strict";
import { discountAfterTax, gstChoices, invoicePayload, invoiceProblem, invoiceToForm, invoiceTotals, isTaxCode, localDate, newInvoice, newItem } from "./manualInvoice.js";

const lunch = { description: "Lunch", quantity: "100", unitPrice: "50", gstRate: "5", hsnSac: "996331" };
const filled = patch => ({ ...newInvoice(), customerName: "Acme", lineItems: [lunch], ...patch });

test("the discount comes off first and GST is added to what is left", () => {
  assert.deepEqual(invoiceTotals(filled()), { items: 5000, discount: 0, taxable: 5000, tax: 250, total: 5250 });
  assert.deepEqual(invoiceTotals(filled({ discountAmount: "500" })), { items: 5000, discount: 500, taxable: 4500, tax: 225, total: 4725 });
  const mixed = [{ ...lunch, quantity: "1", unitPrice: "3000" }, { ...lunch, quantity: "1", unitPrice: "1000", gstRate: "18" }];
  assert.equal(invoiceTotals(filled({ lineItems: mixed, discountAmount: "400" })).tax, 297);
  // As on the server, 5% of 10.10 is 0.505 and rounds up; SGST takes the odd paisa.
  assert.equal(invoiceTotals(filled({ lineItems: [{ ...lunch, quantity: "1", unitPrice: "10.10" }] })).tax, 0.51);
});

test("older invoices are recognised by their total", () => {
  assert.equal(discountAfterTax({ discountAmount: 150, taxableAmount: 5000, totalTax: 250, grandTotal: 5100 }), true);
  assert.equal(discountAfterTax({ discountAmount: 500, taxableAmount: 4500, totalTax: 225, grandTotal: 4725 }), false);
  assert.equal(discountAfterTax({ discountAmount: 0, taxableAmount: 5000, totalTax: 250, grandTotal: 5250 }), false);
});

test("the first problem is named with its item", () => {
  assert.equal(invoiceProblem(newInvoice()).field, "customer");
  assert.equal(invoiceProblem(filled()), null);
  assert.deepEqual([invoiceProblem(filled({ lineItems: [lunch, newItem()] })).item, invoiceProblem(filled({ lineItems: [lunch, newItem()] })).field], [1, "description"]);
  assert.equal(invoiceProblem(filled({ lineItems: [{ ...lunch, gstRate: "" }] })).field, "gstRate");
  assert.equal(invoiceProblem(filled({ lineItems: [{ ...lunch, unitPrice: "" }] })).field, "unitPrice");
  assert.equal(invoiceProblem(filled({ discountAmount: "5001" })).field, "discountAmount");
  assert.equal(invoiceProblem(filled({ linked: true })).field, "linkedOrderId");
});

test("a draft opens and saves back the same", () => {
  const payload = invoicePayload(filled({ customerGstin: "36ABCDE1234F1Z5", placeOfSupplyState: "Telangana", linked: true, linkedOrderId: "12", notes: "Hi" }));
  const server = { ...payload, id: 4, lineItems: payload.lineItems.map(line => ({ ...line, quantity: "100.000", gstRate: "5.0000" })) };
  assert.deepEqual(invoicePayload(invoiceToForm(server)), payload);
});

test("rates, codes and dates", () => {
  assert.deepEqual(gstChoices("12"), ["0", "5", "12", "18", "40"]);
  assert.equal(isTaxCode("NA"), false);
  assert.equal(isTaxCode("996331"), true);
  assert.equal(localDate(new Date(2026, 11, 3, 1, 0)), "2026-12-03");
  assert.equal(newItem({ gstRate: "5", hsnSac: "996331" }).gstRate, "5");
});
