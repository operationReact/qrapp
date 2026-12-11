import test from "node:test";
import assert from "node:assert/strict";
import {allowsPortal,describeLoginError} from "./portalLoginErrors.js";
test("portal role matrix requires operator entry for staff and rejects cross-portal access",()=>{
 const matrix={CUSTOMER:"customer",SUPER_ADMIN:"operator",ADMIN:"operator",MANAGER:"operator",KITCHEN_STAFF:"operator",PARTNER_ADMIN:"partner",PARTNER_USER:"partner",VENDOR:"vendor",OPERATOR_ADMIN:"operator",OPERATOR_STAFF:"operator"};
 for(const [role,allowed] of Object.entries(matrix))for(const portal of ["customer","partner","vendor","operator"])assert.equal(allowsPortal({role},portal),portal===allowed,role+" "+portal);
});
test("credential and wrong-portal errors are distinct and safe",()=>{
 const err=(status,data)=>({response:{status,data}});
 assert.match(describeLoginError(err(403,{code:"portal_access_denied"}),"partner").message,/Corporate Partner Portal/);
 assert.equal(describeLoginError(err(401,"invalid_credentials"),"partner").code,"invalid_credentials");
 assert.doesNotMatch(describeLoginError(err(401,"invalid_credentials"),"partner").message,/reset|setup password/i);
 assert.equal(describeLoginError(err(403,{code:"account_inactive"}),"partner").code,"account_inactive");
 assert.equal(describeLoginError(err(429,{}),"partner").code,"rate_limited");
 assert.equal(describeLoginError(err(503,{message:"internal database details"}),"partner").code,"sign_in_unavailable");
 assert.equal(describeLoginError(new Error("Network Error"),"partner").code,"network_error");
});

test("legacy admin flags require operator login",()=>{
 for(const user of [{isAdmin:true},{isSuperUser:true}]) {
  assert.equal(allowsPortal(user,"customer"),false);
  assert.equal(allowsPortal(user,"operator"),true);
 }
 assert.match(describeLoginError({response:{status:403,data:{code:"portal_access_denied"}}},"customer").message,/Operator Login/);
});
