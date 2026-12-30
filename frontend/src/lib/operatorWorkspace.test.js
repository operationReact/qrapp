import test from "node:test";
import assert from "node:assert/strict";
import { invitePlaces, periodProblem, revenuePeriod, settlementAmount, settlementLines, settlementState, workspaceError } from "./operatorWorkspace.js";

const places = [{ id: 1, name: "Palni", active: true, operatingModel: "OPERATOR_MANAGED", operatorName: "Spicy Treatz" }, { id: 2, name: "UrbanWrk", active: true, operatingModel: "SELF_OPERATED" }, { id: 3, name: "Mindspace", active: false }, { id: 4, name: "New", active: true, operatingModel: null }];

test("every open food court is listed for an invitation, with the reason one can't be chosen", () => {
  const list = invitePlaces(places, [{ id: 9, locationId: 2, status: "INVITED", businessName: "Akhilesh" }]);
  assert.deepEqual(list.map(row => [row.place.name, row.free, row.text]), [["New", true, "Not set up yet"], ["Palni", false, "Already run by Spicy Treatz"], ["UrbanWrk", false, "Akhilesh is already invited"]]);
  assert.equal(invitePlaces(places, [{ id: 9, locationId: 2, status: "REVOKED", businessName: "Akhilesh" }]).find(row => row.place.id === 2).free, true, "A cancelled invitation doesn't hold the food court");
});
test("a settlement says where it stands and its lines add up to its amount", () => {
  const draft = { eligibleSales: 1000, appCommission: 70, spaceCommission: 100, gatewayCharges: 20, commissionTax: 30, withholding: 0, reviewAmount: 780 };
  assert.equal(settlementLines(draft).reduce((sum, row) => sum + row.value, 0), settlementAmount(draft));
  const paid = { ...draft, approvedAt: "x", approvedGatewayCharges: 25, refundDeduction: 50, collectionAdjustment: 5, approvedAmount: 720 };
  assert.equal(settlementLines(paid).reduce((sum, row) => sum + row.value, 0), 720);
  assert.deepEqual([draft, paid, { ...paid, payoutState: "REQUESTED" }, { ...paid, payoutState: "RECORDED" }, { ...paid, payoutState: "CONFIRMED" }, { ...paid, payoutState: "CANCELLED" }, { ...paid, voidedAt: "x" }].map(row => settlementState(row).key), ["draft", "approved", "requested", "sent", "paid", "stopped", "void"]);
});
test("periods follow the calendar and stay within what the server accepts", () => {
  assert.deepEqual(revenuePeriod("month", "2026-12-30"), { from: "2026-12-01", to: "2026-12-30" });
  assert.deepEqual(revenuePeriod("last", "2027-01-05"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(revenuePeriod("week", "2027-01-05"), { from: "2026-12-30", to: "2027-01-05" });
  assert.equal(periodProblem({ from: "2026-10-01", to: "2027-01-01" }), null); assert.equal(periodProblem({ from: "2026-10-01", to: "2027-01-02" }), "Choose up to 93 days.");
  assert.equal(workspaceError({ response: { data: { message: "operator_name_exists" } } }, "x"), "An operator with this name is already here.");
});
