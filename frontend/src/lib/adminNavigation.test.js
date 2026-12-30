import test from "node:test";
import assert from "node:assert/strict";
import { ADMIN_NAVIGATION, recommendationWorkspacePath } from "./adminNavigation.js";
import { ROLE, hasRole } from "./roles.js";

const all = ADMIN_NAVIGATION.flatMap(group => group.items);
const visible = role => ADMIN_NAVIGATION.map(group => ({
  ...group, items: group.items.filter(item => hasRole({role}, item.roles))
})).filter(group => group.items.length);

test("all 58 existing admin routes are unique and assigned to a section", () => {
  assert.equal(all.length, 58);
  assert.equal(new Set(all.map(item => item.to)).size, 58);
  assert.equal(ADMIN_NAVIGATION.length, 10);
  assert.equal(recommendationWorkspacePath("/admin/cart-rules"), "/admin/recommendations");
});
test("role filtering retains admin boundaries and limited kitchen / manager navigation", () => {
  const paths = role => visible(role).flatMap(group => group.items.map(item => item.to));
  assert.deepEqual(paths(ROLE.KITCHEN_STAFF), ["/admin/kitchen-queue"]);
  assert.deepEqual(paths(ROLE.MANAGER).sort(), ["/admin/kitchen-queue","/admin/help-desk","/admin/menu","/admin/menu-categories","/admin/menu-bulk-upload","/admin/menu-reviews","/admin/menu-image-studio","/admin/menu-trash","/admin/mrp-product","/admin/mrp-categories","/admin/global-products","/admin/stock-management","/admin/extra-income"].sort());
  assert.ok(paths(ROLE.ADMIN).includes("/admin/staff-attendance"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/cost-expenses"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/control-center"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/cost-expenses"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/control-center"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/letterhead"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/letterhead"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/company-documents"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/company-documents"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/settlements"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/settlements"));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/menu-reviews"));
  assert.deepEqual(paths(ROLE.CUSTOMER), []);
});
test("section membership matches task workflow", () => {
  const section = path => ADMIN_NAVIGATION.find(group => group.items.some(item => item.to === path)).section;
  assert.equal(section("/admin/menu"), "Menu management");
  for (const p of ["/admin/menu-categories", "/admin/menu-bulk-upload", "/admin/menu-image-studio", "/admin/menu-trash", "/admin/mrp-categories"]) assert.equal(section(p), "Menu management");
  assert.equal(section("/admin/pre-orders"), "Orders & service");
  assert.equal(section("/admin/help-desk"), "Orders & service");
  assert.equal(section("/admin/staff-attendance"), section("/admin/location-staff"));
  assert.equal(section("/admin/financial-review"), section("/admin/location-expenses"));
  assert.equal(section("/admin/ingredients"), section("/admin/stock-management"));
});

import { applyNavigationVisibility, toggleHidden, EMPTY_NAVIGATION_VISIBILITY } from "./adminNavigation.js";
test("hidden sections and pages leave the menu without losing page settings", () => {
  const groups = visible(ROLE.SUPER_ADMIN);
  const vis = { hiddenSections: ["Finance"], hiddenPages: ["/admin/gst-sales", "/admin/promotions"] };
  const shown = applyNavigationVisibility(groups, vis);
  const paths = shown.flatMap(g => g.items.map(i => i.to));
  assert.ok(!shown.some(g => g.section === "Finance"));
  assert.ok(!paths.includes("/admin/promotions"));
  assert.ok(paths.includes("/admin/milestones"));
  const reshown = applyNavigationVisibility(groups, toggleHidden(vis, "hiddenSections", "Finance"));
  const financePaths = reshown.find(g => g.section === "Finance").items.map(i => i.to);
  assert.ok(financePaths.includes("/admin/financial-review"));
  assert.ok(!financePaths.includes("/admin/gst-sales"), "page hidden on its own stays hidden");
  assert.deepEqual(applyNavigationVisibility(groups, EMPTY_NAVIGATION_VISIBILITY), groups.filter(g => g.items.length));
  const allHidden = applyNavigationVisibility(visible(ROLE.ADMIN), { hiddenSections: ["Marketing & growth"], hiddenPages: [] });
  assert.ok(!allHidden.some(g => g.section === "Marketing & growth"));
});
test("Menu Visibility is Super Admin only and can't be hidden", () => {
  const paths = role => visible(role).flatMap(g => g.items.map(i => i.to));
  assert.ok(paths(ROLE.SUPER_ADMIN).includes("/admin/menu-visibility"));
  assert.ok(!paths(ROLE.ADMIN).includes("/admin/menu-visibility"));
  const shown = applyNavigationVisibility(visible(ROLE.SUPER_ADMIN), { hiddenSections: ["Administration"], hiddenPages: ["/admin/menu-visibility"] });
  assert.deepEqual(shown.find(g => g.section === "Administration").items.map(i => i.to), ["/admin/menu-visibility"]);
  assert.ok(!applyNavigationVisibility(visible(ROLE.ADMIN), { hiddenSections: ["Administration"], hiddenPages: [] }).some(g => g.section === "Administration"));
});

import { applyOperatorNavigation, withoutOperatorPages, hiddenFromOperator } from "./adminNavigation.js";
test("admins and operators send items for approval; pages made of prices are the super admin's, and an operator also loses what only Bro & Bro decides", () => {
  const paths = operator => applyOperatorNavigation(visible(ROLE.ADMIN), operator).flatMap(g => g.items.map(i => i.to));
  assert.ok(paths(true).includes("/admin/extra-income")); assert.ok(!paths(false).includes("/admin/extra-income"));
  assert.equal(applyOperatorNavigation(visible(ROLE.ADMIN), true).find(g => g.section === "Menu management").items.find(i => i.to === "/admin/extra-income")?.label, "Bro & Bro Exclusive Menu");
  assert.ok(paths(true).includes("/admin/menu-reviews")); assert.ok(paths(false).includes("/admin/menu-reviews"));
  for (const p of ["/admin/curated-combos", "/admin/item-recommendations"]) { assert.ok(!paths(true).includes(p), p); assert.ok(!paths(false).includes(p), p); }
  for (const p of ["/admin/mrp-product", "/admin/promotions", "/admin/financial-review"]) {
    assert.ok(!paths(true).includes(p), p); assert.ok(paths(false).includes(p), p); assert.ok(hiddenFromOperator(p), p);
  }
  for (const p of ["/admin", "/admin/menu", "/admin/kitchen-queue", "/admin/my-agreements", "/admin/party-orders"]) { assert.ok(paths(true).includes(p), p); assert.ok(!hiddenFromOperator(p), p); }
});

test("the exclusive menu is one link: a super admin manages it, an operator sees their share", () => {
  const links = groups => groups.flatMap(group => group.items).filter(item => item.label === "Bro & Bro Exclusive Menu").map(item => item.to);
  assert.deepEqual(links(withoutOperatorPages(ADMIN_NAVIGATION)), ["/admin/exclusive-menu"]);
  const admin = ADMIN_NAVIGATION.map(group => ({ ...group, items: group.items.filter(item => item.roles.includes("ADMIN")) }));
  assert.deepEqual(links(applyOperatorNavigation(admin, true)), ["/admin/extra-income"]);
  assert.deepEqual(links(applyOperatorNavigation(admin, false)), []);
});
