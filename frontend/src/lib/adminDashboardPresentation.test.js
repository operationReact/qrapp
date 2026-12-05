import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
const panels=read("../components/admin/dashboard/DashboardPanels.jsx");
const route=read("../routes/admin/index.jsx");
const css=read("../styles/admin-dashboard-premium.css");
test("compact dashboard retains all seven financial metrics and tax breakdown",()=>{
 for(const label of ["Revenue","Orders","Avg. order value","Est. profit","MRP sales","MRP units","Total GST"]) assert.ok(panels.includes('label: "'+label+'"'),label);
 for(const field of ["retail.cgst","retail.sgst","retail.igst","current.totalRevenue","current.totalEstimatedProfit"]) assert.ok(panels.includes(field),field);
 assert.match(css,/adp-kpi-card--hero \{ grid-column:1\/-1/);
});
test("dashboard preserves operational navigation, date and location selection and charts",()=>{
 for(const field of ["placedOrders","preparingOrders","readyOrders","delayedOrders","attentionOrders","liveOrdersQueue","/admin/kitchen-queue","RevenueChart","setMetric(value)"]) assert.ok(panels.includes(field),field);
 for(const field of ["LocationSelector","SectionLocationSelector","setRangeKey","salesSummaryOptions","dailySalesRangeOptions","retailGstOptions","inventoryAlertsOptions","NeedsAttention"]) assert.ok(route.includes(field),field);
});
test("failed live and retail requests are not rendered as successful empty states",()=>{
 const live=panels.slice(panels.indexOf("export function LiveOperations"),panels.indexOf("export function Top"));
 assert.ok(live.indexOf('error ? <ErrorState')<live.indexOf('className="adp-queue-list'));
 assert.match(live,/Orders in progress/);
 assert.match(panels,/retailError && \["MRP sales", "MRP units", "Total GST"\]/);
 assert.match(css,/adp-attention:empty \{ display:none/);
});
