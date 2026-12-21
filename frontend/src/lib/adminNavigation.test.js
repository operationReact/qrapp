import test from "node:test";
import assert from "node:assert/strict";
import { ADMIN_NAVIGATION, recommendationWorkspacePath } from "./adminNavigation.js";
import { ROLE, hasRole } from "./roles.js";

const all = ADMIN_NAVIGATION.flatMap(group => group.items);
const visible = role => ADMIN_NAVIGATION.map(group => ({
  ...group, items: group.items.filter(item => hasRole({role}, item.roles))
})).filter(group => group.items.length);

test("all 42 existing admin routes are unique and assigned to a section", () => {
  assert.equal(all.length, 42);
  assert.equal(new Set(all.map(item => item.to)).size, 42);
  assert.equal(ADMIN_NAVIGATION.length, 10);
  assert.equal(recommendationWorkspacePath("/admin/cart-rules"), "/admin/recommendations");
});
test("role filtering retains admin boundaries and limited kitchen / manager navigation", () => {
  const paths = role => visible(role).flatMap(group => group.items.map(item => item.to));
  assert.deepEqual(paths(ROLE.KITCHEN_STAFF), ["/admin/kitchen-queue"]);
  assert.deepEqual(paths(ROLE.MANAGER).sort(), ["/admin/kitchen-queue","/admin/menu","/admin/mrp-product","/admin/global-products","/admin/stock-management"].sort());
  assert.ok(paths(ROLE.ADMIN).includes("/admin/staff-attendance"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/cost-expenses"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/control-center"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/cost-expenses"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/control-center"));
  assert.deepEqual(paths(ROLE.CUSTOMER), []);
});
test("section membership matches task workflow", () => {
  const section = path => ADMIN_NAVIGATION.find(group => group.items.some(item => item.to === path)).section;
  assert.equal(section("/admin/menu"), "Menu management");
  assert.equal(section("/admin/pre-orders"), "Orders & service");
  assert.equal(section("/admin/staff-attendance"), section("/admin/location-staff"));
  assert.equal(section("/admin/financial-review"), section("/admin/location-expenses"));
  assert.equal(section("/admin/ingredients"), section("/admin/stock-management"));
});
