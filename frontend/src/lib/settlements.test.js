import test from "node:test";
import assert from "node:assert/strict";
import { addUp, bars, linesCsv, payoutsCsv, pick, steps } from "./settlements.js";

const row = (id, more) => ({ id, amount: 97.64, status: "processed", utr: `UTR${id}`, createdAt: "2026-12-30T05:00:00Z", complete: true, oldAccount: false, payments: 1, collected: 100, charges: 2, chargesGst: 0.36, refunds: 0, other: 0, ...more });

test("steps add up to what reached the bank", () => {
  const total = addUp([row(1), row(2, { amount: 47.64, refunds: 50 }), row(3, { complete: false, amount: 10, collected: 0 }), row(4, { status: "failed" })]);
  assert.equal(total.settled, 155.28); assert.equal(total.count, 3); assert.equal(total.waiting, 1);
  const list = steps(total, total.explained), net = list.pop();
  assert.equal(Math.round(list.reduce((sum, step) => sum + step.value, 0) * 100) / 100, net.value);
  assert.ok(!list.some(step => step.key === "other"));
});
test("filters by state, account and bank reference", () => {
  const rows = [row(1), row(2, { oldAccount: true }), row(3, { status: "failed" }), row(4, { status: "created" })];
  assert.deepEqual(pick(rows, { state: "failed" }).map(r => r.id), [3]);
  assert.deepEqual(pick(rows, { account: "old" }).map(r => r.id), [2]);
  assert.deepEqual(pick(rows, { search: " utr4 " }).map(r => r.id), [4]);
});
test("bars use the day in India and turn into months for long periods", () => {
  assert.deepEqual(bars([row(1, { createdAt: "2026-12-29T20:00:00Z" }), row(2)]), [{ key: "2026-12-30", amount: 195.28 }]);
  const many = Array.from({ length: 40 }, (_, i) => row(i, { amount: 1, createdAt: new Date(Date.UTC(2026, 10, 1 + i, 6)).toISOString() }));
  assert.deepEqual(bars(many), [{ key: "2026-11", amount: 30 }, { key: "2026-12", amount: 10 }]);
});
test("exports are safe to open and never show missing details as zero", () => {
  assert.match(payoutsCsv([row(1, { complete: false })]), /Pending,Pending/);
  const text = linesCsv([{ type: "refund", location: '=A1,"x"', net: -50, amount: 50 }]);
  assert.match(text, /"'=A1,""x"""/); assert.match(text, /,-50$/);
});
