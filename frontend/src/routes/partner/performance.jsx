import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { usePartner } from "@/context/PartnerContext";
import { getPartnerAnalyticsOverview } from "@/services/partner-portal-service";
import { InsightFilter } from "@/components/partner/PartnerInsightsComponents";
import { SectionTabs, Disclosure } from "@/components/partner/PartnerCompactNavigation";
import { PartnerComparisonIndicator, PartnerLocationPerformance, PartnerOrderStatusChart, PartnerPeakHours, PartnerSalesTrendChart, PartnerTopItems, PartnerVendorPerformance } from "@/components/partner/PartnerAnalyticsComponents";
import { businessToday, resolveRange, REPORT_PRESETS, validateRange, formatRangeLabel } from "@/lib/partnerReports";
import { money,count,percent,revenueBridge,signedMoney,hourlyBuckets,peakHour,hourLabel,orderMix,strongestDay,dateLabel } from "@/lib/partnerExecutive";
const sections=[["sales","Sales"],["orders","Orders"],["menu","Menu"],["vendors","Vendors"],["locations","Locations"]];
export const Route=createFileRoute("/partner/performance")({validateSearch:search=>({section:sections.some(([id])=>id===search.section)?search.section:"sales"}),component:PartnerPerformance});
function PartnerPerformance(){
 const {analyticsLocationId,analyticsPreset,setAnalyticsPreset,analyticsCustom,setAnalyticsCustom}=usePartner();
 const today=businessToday(), range=resolveRange(analyticsPreset,today,analyticsCustom||resolveRange("last7",today));
 const error=validateRange(range,today);
 const {section}=Route.useSearch(),navigate=Route.useNavigate();
 const query=useQuery({queryKey:["bb-bi-current",analyticsLocationId||undefined,range.startDate,range.endDate],queryFn:()=>getPartnerAnalyticsOverview({...range,locationId:analyticsLocationId||undefined}),enabled:!error,retry:false});
 const d=query.data,s=d?.summary,cmp=d?.comparison,bridge=revenueBridge(cmp),peak=peakHour(hourlyBuckets(d?.hourlyDistribution)),mix=orderMix(d?.orderStatus),best=strongestDay(d?.trend);
 const selectPreset=value=>{if(value==="custom")setAnalyticsCustom(range);setAnalyticsPreset(value)};
 return <section className="partner-analytics-page bb-compact-page"><div className="bb-mobile-title"><div><h1>Business</h1><p>{formatRangeLabel(range)}</p></div><InsightFilter icon={CalendarDays} label="Date range" value={analyticsPreset} options={REPORT_PRESETS} onChange={selectPreset}/></div>
 {analyticsPreset==="custom"&&<div className="partner-custom-dates"><input aria-label="Start date" type="date" value={range.startDate} max={range.endDate} onChange={e=>setAnalyticsCustom({...range,startDate:e.target.value})}/><span>to</span><input aria-label="End date" type="date" value={range.endDate} min={range.startDate} max={today} onChange={e=>setAnalyticsCustom({...range,endDate:e.target.value})}/></div>}
 <nav className="bb-business-switch" aria-label="Business destinations"><Link to="/partner/performance" search={{section:"sales"}} className="is-active">Performance</Link><Link to="/partner/insights" search={{section:"adoption"}} className="">Employees</Link><Link to="/partner/reports" className="">Reports</Link></nav><SectionTabs options={sections} value={section} onChange={section=>navigate({search:{section},replace:true})} label="Analytics topics"/>
 {error?<p role="alert">{error}</p>:query.isLoading?<p>Loading analytics…</p>:query.isError?<p role="alert">Analytics unavailable. <button onClick={()=>query.refetch()}>Retry</button></p>:<>
 {section==="sales"&&<><section className="bb-topic-panel"><span>Gross sales</span><h2>{money(s?.grossSales)}</h2><PartnerComparisonIndicator label="vs prior period" value={cmp?.salesChangePercent}/>{bridge&&<div className="bb-topic-matrix"><div>Previous period <b>{money(bridge.previousSales)}</b></div><div>Revenue difference <b>{signedMoney(bridge.delta)}</b></div><div>Order volume effect <b>{signedMoney(bridge.volume)}</b></div><div>Average spend effect <b>{signedMoney(bridge.spend)}</b></div></div>}<div className="bb-topic-matrix"><div>Average order value <b>{Number(s?.orders)>0?money(s.averageOrderValue):"—"}</b></div>{best&&<div>Best day <b>{dateLabel(best.date)} · {money(best.sales)}</b></div>}</div><small>Revenue effects are arithmetic contributions, not proof of underlying causes.</small></section><Disclosure title="Daily revenue chart"><PartnerSalesTrendChart trend={d?.trend}/></Disclosure></>}
 {section==="orders"&&<><section className="bb-topic-panel"><span>Recorded orders</span><h2>{count(mix.total)}</h2><div className="bb-topic-matrix">{mix.rows.map(r=><div key={r.status}><span>{r.status.replaceAll("_"," ").toLowerCase()}</span><b>{count(r.orders)} · {percent(r.share)}</b></div>)}<div>Peak hour (IST) <b>{peak?hourLabel(peak.hour)+" · "+count(peak.orders):"—"}</b></div></div></section><Disclosure title="Hourly demand chart"><PartnerPeakHours hourlyDistribution={d?.hourlyDistribution}/></Disclosure></>}
 {section==="menu"&&<><PartnerTopItems items={d?.topItems?.slice(0,5)}/>{d?.topItems?.length>5&&<Disclosure title="Remaining ranked items"><PartnerTopItems items={d.topItems.slice(5)}/></Disclosure>}</>}
 {section==="vendors"&&<><p className="bb-topic-note">Vendor order counts may overlap when one customer order contains items from multiple vendors.</p><PartnerVendorPerformance vendors={d?.vendors?.slice(0,5)}/>{d?.vendors?.length>5&&<Disclosure title="More vendors"><PartnerVendorPerformance vendors={d.vendors.slice(5)}/></Disclosure>}</>}
 {section==="locations"&&<PartnerLocationPerformance locations={d?.locations}/>}
 <Disclosure title="Operational tools"><div className="bb-business-tools"><Link to="/partner/orders">Order records</Link><Link to="/partner/menu">Menu catalogue</Link><Link to="/partner/feedback">Feedback</Link></div></Disclosure>
 </>}
 </section>;
}
