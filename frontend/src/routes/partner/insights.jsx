import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { usePartner } from "@/context/PartnerContext";
import { partnerInsightsEngagementOptions, partnerInsightsMenuOptions, partnerInsightsOverviewOptions } from "@/query/options/partner-insights";
import { InsightError, InsightFilters, InsightKpiGrid, InsightLoading, InsightLocations, InsightMenu, InsightTrend } from "@/components/partner/PartnerInsightsComponents";
import { SectionTabs, Disclosure } from "@/components/partner/PartnerCompactNavigation";
import { businessToday, resolveRange, REPORT_PRESETS, validateRange } from "@/lib/partnerReports";
import { employeeOpportunity, count, percent, money } from "@/lib/partnerExecutive";
const sections=[["adoption","Adoption"],["retention","Retention"],["spending","Spending"],["locations","Locations"],["menu","Menu"]];
export const Route=createFileRoute("/partner/insights")({validateSearch:s=>({section:sections.some(([id])=>id===s.section)?s.section:"adoption"}),component:PartnerInsights});
function PartnerInsights(){
 const {analyticsLocationId,analyticsPreset:preset,setAnalyticsPreset:setPreset,analyticsCustom,setAnalyticsCustom:setCustom}=usePartner();
 const today=businessToday(),custom=analyticsCustom||resolveRange("last7",today),range=resolveRange(preset,today,custom);
 const error=validateRange(range,today),{section}=Route.useSearch(),navigate=Route.useNavigate();
 const params={locationId:analyticsLocationId||undefined,...range};
 const overview=useQuery({...partnerInsightsOverviewOptions(params),enabled:!error&&section!=="menu"});
 const engagement=useQuery({...partnerInsightsEngagementOptions(params),enabled:!error&&section==="retention"});
 const menu=useQuery({...partnerInsightsMenuOptions(params),enabled:!error&&section==="menu"});
 const emp=overview.data?.summary,op=employeeOpportunity(emp);
 const selectedQuery=section==="menu"?menu:overview;
 return <section className="partner-analytics-page bb-compact-page"><div className="bb-mobile-title"><h1>Employee insights</h1></div>
 <InsightFilters preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} today={today} presets={REPORT_PRESETS.filter(([id])=>id!=="custom")} range={range}/>
 <nav className="bb-business-switch" aria-label="Business destinations"><Link to="/partner/performance" search={{section:"sales"}} className="">Performance</Link><Link to="/partner/insights" search={{section:"adoption"}} className="is-active">Employees</Link><Link to="/partner/reports" className="">Reports</Link></nav><SectionTabs options={sections} value={section} onChange={section=>navigate({search:{section},replace:true})}/>
 {error?<p role="alert">{error}</p>:selectedQuery.isLoading?<InsightLoading/>:selectedQuery.isError?<InsightError/>:<>
 {section==="adoption"&&<section className="bb-topic-panel"><span>Employee adoption</span><h2>{percent(op?.adoption)}</h2>{op&&<><div className="bb-bi-track"><i style={{width:(op.adoption??0)+"%"}}/></div><div className="bb-topic-matrix"><div>Active employees <b>{count(op.active)}</b></div><div>Ordering employees <b>{count(op.ordering)}</b></div><div>Not ordering <b>{count(op.notOrdering)}</b></div></div><small>{op.notOrdering>0?"Opportunity: introduce the service to non-ordering employees.":"All active employees ordered in this period."}</small></>}</section>}
 {section==="retention"&&<><section className="bb-topic-panel"><span>Repeat rate</span><h2>{op?.ordering>0?percent(emp?.repeatRate):"—"}</h2><div className="bb-topic-matrix"><div>Repeat employees <b>{count(emp?.repeatEmployees)}</b></div><div>Orders per ordering employee <b>{emp?.averageFrequency??"—"}</b></div></div></section><Disclosure title="Engagement over time">{engagement.isError?<InsightError/>:engagement.isLoading?<InsightLoading/>:<InsightTrend trend={engagement.data?.trend}/>}</Disclosure></>}
 {section==="spending"&&<section className="bb-topic-panel"><span>Average spend per ordering employee</span><h2>{op?.ordering>0?money(emp?.averageSpendPerOrderingEmployee):"—"}</h2><div className="bb-topic-matrix"><div>Completed orders <b>{count(emp?.completedOrders)}</b></div><div>Orders per active employee <b>{emp?.ordersPerActiveEmployee??"—"}</b></div></div></section>}
 {section==="locations"&&<InsightLocations locations={overview.data?.locations}/>}
 {section==="menu"&&<InsightMenu menu={menu.data}/>}
 </>}</section>;
}
