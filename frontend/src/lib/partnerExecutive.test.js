import test from "node:test";
import assert from "node:assert/strict";
import { alignedTrend,previousRange,periodDays,axisMoney,orderMix,peakHour,strongestDay,finiteNumber,hourLabel,signedPercent } from "./partnerExecutive.js";
test("equal-length previous periods align through month boundaries without inventing values",()=>{
 const range={startDate:"2026-11-28",endDate:"2026-12-04"};
 assert.equal(periodDays(range),7);
 assert.deepEqual(previousRange(range),{startDate:"2026-11-21",endDate:"2026-11-27"});
 const rows=alignedTrend([{date:"2026-11-28",sales:100,orders:2}],[{date:"2026-11-21",sales:80,orders:1}],range);
 assert.equal(rows.length,7);assert.equal(rows[0].previousSales,80);assert.equal(rows[1].sales,null);assert.equal(rows[1].previousSales,null);
});
test("zero is data; null and invalid are unavailable",()=>{
 assert.equal(finiteNumber(0),0);assert.equal(finiteNumber(null),null);assert.equal(finiteNumber("NaN"),null);
 assert.equal(signedPercent(null),"No prior data");assert.equal(axisMoney(500),"₹500");assert.equal(axisMoney(12500),"₹12.5k");assert.equal(axisMoney(150000),"₹1.5L");
 assert.equal(hourLabel(0),"12 AM");assert.equal(hourLabel(12),"12 PM");
});
test("operating insights are derived from observed values",()=>{
 assert.equal(peakHour([{hour:10,orders:0},{hour:12,orders:25}]).hour,12);
 assert.equal(peakHour([{hour:10,orders:0}]),null);
 assert.equal(strongestDay([{date:"2026-11-28",sales:5},{date:"2026-11-29",sales:10}]).date,"2026-11-29");
 const mix=orderMix([{status:"COMPLETED",orders:90},{status:"CANCELLED",orders:10}]);
 assert.equal(mix.total,100);assert.equal(mix.cancelRate,10);assert.equal(orderMix([]).cancelRate,null);
});

import { hourlyBuckets,employeeOpportunity,revenueBridge } from "./partnerExecutive.js";
test("hourly share is nonnegative and duplicates aggregate",()=>{
 const rows=hourlyBuckets([{hour:12,orders:18,sharePercent:-96.23},{hour:12,orders:10},{hour:13,orders:12}]);
 assert.equal(rows.length,2);assert.equal(rows[0].orders,28);assert.equal(rows[0].sharePercent,70);assert.equal(rows[1].sharePercent,30);
});
test("revenue bridge reconciles with actual totals and avoids missing denominators",()=>{
 const b=revenueBridge({currentSales:90960.45,previousSales:98421,currentOrders:432,previousOrders:450});
 assert.ok(Math.abs(b.volume+b.spend-b.delta)<0.000001);
 assert.equal(b.primary,"volume");assert.equal(revenueBridge({currentSales:1,previousSales:0,currentOrders:1,previousOrders:0}),null);
});
test("employee opportunity counts only valid denominators",()=>{
 assert.deepEqual(employeeOpportunity({activeEmployees:240,orderingEmployees:174}),{active:240,ordering:174,notOrdering:66,adoption:72.5});
 assert.equal(employeeOpportunity({activeEmployees:0,orderingEmployees:1}),null);
});
