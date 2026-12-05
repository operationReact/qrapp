import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("home leads with actual commission and compact workplace impact",()=>{
 const source=read("../components/partner/PartnerExecutiveDashboard.jsx").split("export function ExecutiveIntelligence(){")[1];
 assert.match(source,/partnerFinancePreviewOptions\(periods\[0\]\)/);
 assert.match(source,/agreementCoverage===true/);
 assert.match(source,/Month-to-date preview · not a payout/);
 assert.match(source,/Partner-wide · all authorized locations/);
 assert.match(source,/status!=="VOID"&&r.status!=="DRAFT"/);
 assert.equal((source.match(/<ImpactRing /g)||[]).length,2);
 assert.match(source,/className="bb-growth-opportunity"/);
 assert.doesNotMatch(source,/<(Panel|RevenueComparisonChart|OrderVolumeChart|RankList)\b/);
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
 assert.match(shell,/label="Earnings" icon=\{Wallet\}/);
 assert.match(shell,/label="Business" icon=\{BarChart3\}/);
 assert.match(shell,/<span>Account<\/span>/);
});
