import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("home contains only summary, three highlights and navigation shortcuts",()=>{
 const source=read("../components/partner/PartnerExecutiveDashboard.jsx").split("export function ExecutiveIntelligence(){")[1];
 assert.equal((source.match(/className="bb-home-highlight"/g)||[]).length,3);
 assert.match(source,/className="bb-home-summary"/);
 assert.match(source,/className="bb-home-shortcuts"/);
 assert.doesNotMatch(source,/<(Panel|RevenueComparisonChart|OrderVolumeChart|RankList)\b/);
 assert.match(source,/section:"sales"/);assert.match(source,/section:"orders"/);assert.match(source,/section:"vendors"/);
});
test("analytics and reports disclose details only when requested",()=>{
 const performance=read("../routes/partner/performance.jsx");
 for(const section of ["sales","orders","menu","vendors","locations"])assert.match(performance,new RegExp('section==="'+section+'"'));
 assert.match(performance,/slice\(0,5\)/);
 const reports=read("../routes/partner/reports.jsx");
 assert.match(reports,/enabled: descriptor.type===selected/);
 assert.match(reports,/selected===descriptor.type&&<ReportCard/);
});
test("analytics pages share date scope and preserve demo separation",()=>{
 const context=read("../context/PartnerContext.jsx");
 assert.match(context,/analyticsPreset,setAnalyticsPreset/);
 const shell=read("../routes/partner.jsx");
 assert.match(shell,/switchPartnerDemoMode/);assert.match(shell,/Synthetic data · Read-only/);
 assert.match(shell,/label="Finance" icon=\{Wallet\}/);
});
