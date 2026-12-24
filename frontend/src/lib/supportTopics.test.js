import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categoryLabel, initialTicketDraft, isActiveStatus, statusLabel, TICKET_CATEGORIES, formatTicketTime } from "./supportTopics.js";

test("topics match the server's categories", () => {
  const java = readFileSync(new URL("../../../backend/src/main/java/com/broandbro/qrapp/service/SupportTicketService.java", import.meta.url), "utf8");
  for (const [type, cats] of Object.entries(TICKET_CATEGORIES)) {
    const line = java.match(new RegExp(`TYPE_${type}, List\\.of\\(([^)]*)\\)`, "s"))[1];
    const serverIds = [...line.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
    assert.deepEqual(cats.map(([id]) => id), serverIds, type);
  }
});

test("labels and statuses", () => {
  assert.equal(categoryLabel("COMPLAINT", "FOOD_SAFETY"), "Food safety (foreign object, illness)");
  assert.equal(categoryLabel("SUPPORT", "NOPE"), "Something else");
  assert.equal(statusLabel("WAITING_ON_CUSTOMER"), "Waiting for your reply");
  assert.equal(statusLabel("WAITING_ON_CUSTOMER", true), "Waiting on customer");
  assert.ok(isActiveStatus("IN_PROGRESS"));
  assert.ok(!isActiveStatus("RESOLVED"));
});

test("links prefill only valid values", () => {
  assert.deepEqual(initialTicketDraft({ type: "complaint", orderId: "123" }), { type: "COMPLAINT", category: "", orderId: 123 });
  assert.deepEqual(initialTicketDraft({ type: "support", category: "wallet" }), { type: "SUPPORT", category: "WALLET", orderId: null });
  assert.deepEqual(initialTicketDraft({ type: "x", category: "WALLET", orderId: "1;drop" }), { type: "", category: "", orderId: null });
  assert.equal(formatTicketTime("2026-12-24T16:05:00"), "24 Dec, 4:05 pm");
});
