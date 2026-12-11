import test from "node:test";
import assert from "node:assert/strict";
import { ROLE, canAccessAdmin, canSelectAllLocations, isKitchenStaffOnly, hasRole, userRoles } from "./roles.js";

const asUser = (roles, flags = {}) => ({ info: { roles }, ...flags });

test("userRoles normalizes ROLE_ prefixes and SUPERUSER alias", () => {
  assert.deepEqual(userRoles({ role: "ROLE_ADMIN" }), [ROLE.ADMIN]);
  assert.deepEqual(userRoles({ info: { roles: ["SUPERUSER"] } }), [ROLE.SUPER_ADMIN]);
});

test("kitchen staff can reach the admin area (kitchen queue)", () => {
  assert.equal(canAccessAdmin(asUser([ROLE.KITCHEN_STAFF])), true);
});

test("isKitchenStaffOnly is true only for pure KITCHEN_STAFF users", () => {
  assert.equal(isKitchenStaffOnly(asUser([ROLE.KITCHEN_STAFF])), true);
});

test("isKitchenStaffOnly is false for admin / super admin / manager", () => {
  assert.equal(isKitchenStaffOnly(asUser([ROLE.ADMIN])), false);
  assert.equal(isKitchenStaffOnly(asUser([ROLE.SUPER_ADMIN])), false);
  assert.equal(isKitchenStaffOnly(asUser([ROLE.MANAGER])), false);
});

test("isKitchenStaffOnly is false when combined with a broader admin role", () => {
  assert.equal(isKitchenStaffOnly(asUser([ROLE.KITCHEN_STAFF, ROLE.ADMIN])), false);
  assert.equal(isKitchenStaffOnly(asUser([ROLE.KITCHEN_STAFF], { isSuperUser: true })), false);
  assert.equal(isKitchenStaffOnly(asUser([ROLE.KITCHEN_STAFF], { isAdmin: true })), false);
});

test("isKitchenStaffOnly is false for anonymous / customer users", () => {
  assert.equal(isKitchenStaffOnly(null), false);
  assert.equal(isKitchenStaffOnly(asUser([ROLE.CUSTOMER])), false);
});

test("hasRole respects the super-user flag", () => {
  assert.equal(hasRole({ isSuperUser: true }, [ROLE.ADMIN]), true);
});

test("canSelectAllLocations is true only for SUPER_ADMIN", () => {
  assert.equal(canSelectAllLocations(asUser([ROLE.SUPER_ADMIN])), true);
  assert.equal(canSelectAllLocations({ isSuperUser: true }), true);
});

test("canSelectAllLocations is false for admin / manager / kitchen staff / customer", () => {
  assert.equal(canSelectAllLocations(asUser([ROLE.ADMIN])), false);
  assert.equal(canSelectAllLocations(asUser([ROLE.MANAGER])), false);
  assert.equal(canSelectAllLocations(asUser([ROLE.KITCHEN_STAFF])), false);
  assert.equal(canSelectAllLocations(asUser([ROLE.CUSTOMER])), false);
  assert.equal(canSelectAllLocations(null), false);
});

import { workspaceHome, restoredWorkspaceRedirect } from "./roles.js";
test("restored partner session on app launch reaches partner workspace",()=>{
 for(const role of [ROLE.PARTNER_ADMIN,ROLE.PARTNER_USER]){
   const user={token:"test-token",role};
   assert.equal(workspaceHome(user),"/partner");
   for(const path of ["/","/home","/cart","/profile","/orders","/login","/vendor"])assert.equal(restoredWorkspaceRedirect(user,true,path),"/partner");
   for(const path of ["/partner","/partner/","/partner/performance","/change-password"])assert.equal(restoredWorkspaceRedirect(user,true,path),null);
 }
});
test("vendor restoration is isolated and customer/admin behavior is preserved",()=>{
 const vendor={token:"test",info:{roles:["ROLE_VENDOR"]}};
 assert.equal(restoredWorkspaceRedirect(vendor,true,"/"),"/vendor");
 assert.equal(restoredWorkspaceRedirect(vendor,true,"/vendor/profile"),null);
 assert.equal(restoredWorkspaceRedirect({token:"test",role:ROLE.SUPER_ADMIN},true,"/home"),"/admin");
 assert.equal(restoredWorkspaceRedirect({token:"test",role:ROLE.CUSTOMER},true,"/"),null);
 assert.equal(restoredWorkspaceRedirect({token:"test",role:ROLE.CUSTOMER},true,"/cart"),null);
});
test("routing waits for validated authentication and never trusts a missing token",()=>{
 assert.equal(restoredWorkspaceRedirect({token:"test",role:ROLE.PARTNER_ADMIN},false,"/"),null);
 assert.equal(restoredWorkspaceRedirect({role:ROLE.PARTNER_ADMIN},true,"/"),null);
 assert.equal(restoredWorkspaceRedirect(null,true,"/"),null);
});

test("operator sessions stay in the dedicated workspace",()=>{
 for(const role of ["OPERATOR_ADMIN","OPERATOR_STAFF"]){const user={token:"test",role};assert.equal(restoredWorkspaceRedirect(user,true,"/"),"/operator");assert.equal(restoredWorkspaceRedirect(user,true,"/admin"),"/operator");assert.equal(restoredWorkspaceRedirect(user,true,"/operator"),null);assert.equal(canAccessAdmin(user),false);}
});

import { canViewOperationalDashboard } from "./roles.js";
test("food court dashboard requires a selected admin location and never grants manager or kitchen roles",()=>{
 const admin={role:ROLE.ADMIN,locationAccess:[{location:{id:1},role:ROLE.ADMIN},{location:{id:2},role:ROLE.KITCHEN_STAFF}]};
 assert.equal(canViewOperationalDashboard(admin,1),true);
 assert.equal(canViewOperationalDashboard(admin,null),false);
 assert.equal(canViewOperationalDashboard(admin,2),false);
 for(const role of [ROLE.MANAGER,ROLE.KITCHEN_STAFF,ROLE.CUSTOMER,ROLE.PARTNER_ADMIN]) assert.equal(canViewOperationalDashboard({role},1),false);
 assert.equal(canViewOperationalDashboard({role:ROLE.SUPER_ADMIN},null),true);
});
