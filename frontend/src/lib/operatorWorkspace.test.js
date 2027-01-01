import test from "node:test";
import assert from "node:assert/strict";
import { everyone, findPeople, freePlaces, kindOf, runnerOf, handOver, owedTo, payoutLines, payoutPeriod, periodProblem, removal, settlementAmount, settlementState, workspaceError } from "./operatorWorkspace.js";

const places = [{ id: 1, name: "Palni", active: true, operatingModel: "OPERATOR_MANAGED", operatorId: 5 }, { id: 2, name: "UrbanWrk", active: true, operatingModel: "SELF_OPERATED" }, { id: 3, name: "Mindspace", active: false }, { id: 4, name: "New", active: true, operatingModel: null }];
const operators = [{ id: 5, legalName: "Spicy Treatz", hasRecords: true }, { id: 6, legalName: "Demo", hasRecords: false }, { id: 7, legalName: "Old", removedAt: "x", hasRecords: true }];
const invite = { id: 9, locationId: 2, locationName: "UrbanWrk", status: "SUBMITTED", online: true, businessName: "Tiffins", contactName: "Latha", signerName: "Latha", signedAt: "2026-12-30T05:00:00Z" };

test("only a food court that nobody runs or is joining can be offered", () => {
  assert.deepEqual(freePlaces(places, [invite]).map(place => place.name), ["New"]);
  assert.deepEqual(freePlaces(places, [{ ...invite, status: "REVOKED" }]).map(place => place.name), ["UrbanWrk", "New"]);
});
test("operators, people joining and the ones who left are one list, each with its own status", () => {
  const rows = everyone(operators, places, [invite, { ...invite, id: 10, status: "REVOKED" }, { ...invite, id: 11, status: "ACTIVE", operatorId: 5 }]);
  assert.deepEqual(rows.map(row => [row.name, row.group, row.label, row.where]), [["Bro & Bro", "live", "Default", "UrbanWrk, Mindspace, New"], ["Spicy Treatz", "live", "Live", "Palni"], ["Demo", "live", "Live", "No food court linked"], ["Old", "removed", "Removed", "Records kept"], ["Tiffins", "joining", "To check", "UrbanWrk"], ["Tiffins", "removed", "Cancelled", "UrbanWrk"]]);
  assert.equal(rows[1].papers.id, 11); assert.ok(rows[4].ours && rows[4].signed); assert.equal(rows[4].step, 3); assert.ok(rows[0].isDefault);
  // There is always an operator, chosen or not.
  assert.deepEqual(places.map(runnerOf), [5, "ours", "ours", "ours"]); assert.deepEqual(places.map(kindOf), ["operator", "ours", "off", "ours"]);
  assert.deepEqual(everyone([], [], []).map(row => row.name), ["Bro & Bro"]); assert.equal(findPeople(rows, "palni").length, 1);
});
test("a change of operator says who gains, who loses and what stays", () => {
  const all = { operators, places, invites: [invite], owed: id => id === 5 ? 720 : 0 };
  assert.deepEqual(handOver(places[0], "ours", all), ["Bro & Bro is the operator of Palni again.", "Spicy Treatz can't sign in to it any more, but stays in your list.", "₹720.00 you owe Spicy Treatz stays in Settlements.", "Orders already placed don't change."]);
  assert.deepEqual(handOver(places[1], 6, all), ["Demo can sign in and run UrbanWrk.", "The invitation to Tiffins is cancelled.", "Orders already placed don't change."]);
  assert.match(handOver(places[0], 6, { ...all, places: [...places, { ...places[0], id: 8 }] })[1], /loses this food court only/);
  assert.match(removal({ hasRecords: false }, 0)[0], /deleted completely/); assert.equal(removal({ hasRecords: true }, 10).length, 4);
});
test("a payout says where it stands, and its lines add up to what is paid", () => {
  const adds = draft => assert.equal(Math.round(payoutLines(draft).filter(row => !row.info && !row.total).reduce((sum, row) => sum + row.value, 0) * 100) / 100, settlementAmount(draft));
  const mixed = { operatorId: 5, orders: 9, approvedPayoutOrders: 6, approvedPayout: 500, eligibleSales: 1000, appCommission: 120, spaceCommission: 80, gatewayCharges: 20, commissionTax: 10, withholding: 0, reviewAmount: 770 }, paid = { ...mixed, approvedAt: "x", approvedGatewayCharges: 25, refundDeduction: 50, collectionAdjustment: 5, approvedAmount: 710 };
  adds(mixed); adds(paid);
  const agreed = { orders: 9, approvedPayoutOrders: 9, approvedPayout: 760, eligibleSales: 1000, appCommission: 240, spaceCommission: 0, approvedAt: "x", refundDeduction: 40, approvedAmount: 720 }; adds(agreed);
  assert.deepEqual(payoutLines(agreed).map(row => row.label), ["Sales, without GST", "Approved payout", "Refund", "Approved to pay"]);
  const every = [mixed, paid, { ...paid, payoutState: "REQUESTED" }, { ...paid, payoutState: "RECORDED" }, { ...paid, payoutState: "CONFIRMED" }, { ...paid, payoutState: "CANCELLED" }, { ...paid, voidedAt: "x" }].map(settlementState);
  assert.deepEqual(every.map(row => row.key), ["draft", "approved", "requested", "sent", "paid", "stopped", "void"]); assert.equal(new Set(every.map(row => row.tone)).size, 7, "Each status has its own colour");
  assert.equal(owedTo([mixed, { ...paid, payoutState: "CONFIRMED" }], 5), 770);
});
test("a payout covers up to yesterday, within what the server accepts", () => {
  assert.deepEqual(payoutPeriod("2026-12-30"), { from: "2026-12-01", to: "2026-12-29" }); assert.deepEqual(payoutPeriod("2027-01-01"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(periodProblem({ from: "2026-10-01", to: "2027-01-01" }), null); assert.equal(periodProblem({ from: "2026-10-01", to: "2027-01-02" }), "Choose up to 93 days.");
  assert.equal(workspaceError({ response: { data: { message: "operator_name_exists" } } }, "x"), "An operator with this name is already here.");
});
