import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("cost panel scopes location, keeps shared AWS separate, and does not invent unavailable spend",()=>{
  const s=read("../components/admin/dashboard/CostCenterPanel.jsx");
  for(const key of ["locationId:selected","Shared AWS infrastructure","output_estimate_usd","Input tokens reported","Recent 50 requests",'status==="AVAILABLE"',"not charged in full to each location"])assert.ok(s.includes(key),key);
});

test("cost reporting belongs only to its dedicated super-admin page, not Dashboard",()=>{
  const dashboard=read("../routes/admin/index.jsx");
  assert.doesNotMatch(dashboard,/CostCenterPanel|adp-cost|admin-cost-center/);
  const page=read("../routes/admin/cost-expenses.jsx");
  assert.match(page,/createFileRoute\("\/admin\/cost-expenses"\)/);
  assert.match(page,/<RoleGuard roles=\{ROLE\.SUPER_ADMIN\}>/);
  assert.match(page,/<CostCenterPanel key=\{activeLocationId \?\? "all"\} locationId=\{activeLocationId\} locations=\{availableLocations\}/);
  const nav=read("./adminNavigation.js");
  assert.equal((nav.match(/to: "\/admin\/cost-expenses"/g)||[]).length,1);
  assert.match(nav,/to: "\/admin\/cost-expenses", label: "Cost & Expenses", icon: WalletIcon, roles: \[ROLE\.SUPER_ADMIN\]/);
});
