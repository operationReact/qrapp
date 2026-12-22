import test from "node:test";
import assert from "node:assert/strict";
import { approvalBody, billError, billForm, fileProblem, missingField, readError } from "./expenseBills.js";

const bill = { vendorName: "Balaji", totalAmount: 1240, billDate: "2026-12-20", category: "INGREDIENTS", summary: "Rice", billNumber: null };

test("a fully read bill is ready to approve as it is", () => {
  assert.equal(missingField(billForm(bill), "2026-12-22"), null);
  assert.deepEqual(approvalBody(billForm(bill)), { vendorName: "Balaji", amount: "1240", billDate: "2026-12-20", category: "INGREDIENTS", summary: "Rice", billNumber: "" });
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
