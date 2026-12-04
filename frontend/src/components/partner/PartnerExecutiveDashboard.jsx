import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, TrendingUp, Users, Clock3, Wallet, Store, CircleAlert, CheckCircle2, ChevronRight, BarChart3, FileText } from "lucide-react";
import { usePartner } from "@/context/PartnerContext";
import { getPartnerAnalyticsOverview, getPartnerInsightsOverview, getPartnerFinanceSummary } from "@/services/partner-portal-service";
import { businessToday, resolveRange, formatRangeLabel, REPORT_PRESETS, validateRange } from "@/lib/partnerReports";
import { alignedTrend, previousRange, periodDays, strongestDay, peakHour, orderMix, finiteNumber, money, count, percent, signedPercent, axisMoney, dateLabel, hourLabel, changeTone, hourlyBuckets, employeeOpportunity, revenueBridge, signedMoney } from "@/lib/partnerExecutive";
import { InsightFilter } from "@/components/partner/PartnerInsightsComponents";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const palette={sales:"#9e2541",prior:"#7b899b",orders:"#416c85",hours:"#48816c"};
const tooltipStyle={borderRadius:9,border:"1px solid #e1e5eb",fontSize:12,boxShadow:"0 4px 20px #192b4014"};
const tick={fontSize:11,fill:"#64748b"};
function Change({value,label="vs prior period"}){
  return <span className={"bb-bi-change "+changeTone(value)}>{signedPercent(value)}{finiteNumber(value)!=null&&" "+label}</span>;
}
function Metric({label,value,detail,change}){
  return <div className="bb-bi-metric"><span>{label}</span><strong>{value}</strong>{change!==undefined?<Change value={change}/>:<small>{detail}</small>}</div>;
}
function Panel({title,eyebrow,children,action,wide=false}){
  return <section className={"bb-bi-panel"+(wide?" bb-bi-wide":"")}><header><div><p>{eyebrow}</p><h3>{title}</h3></div>{action}</header>{children}</section>;
}
function Detail({to,children}){return <Link to={to} className="bb-bi-link">{children}<ArrowUpRight size={14}/></Link>}
function ChartState({query,children,hasData}){
  if(query.isLoading)return <div className="bb-bi-chart-state" aria-busy="true">Loading data…</div>;
  if(query.isError)return <div className="bb-bi-chart-state" role="alert">Data unavailable. <button onClick={()=>query.refetch()}>Retry</button></div>;
  if(!hasData)return <div className="bb-bi-chart-state">No activity recorded for this period.</div>;
  return children;
}
function RevenueTooltip({active,payload}){
  if(!active||!payload?.length)return null;
  const p=payload[0].payload;
  return <div className="bb-bi-tooltip"><strong>{dateLabel(p.date)}</strong><div>Current: {money(p.sales)}</div>{p.previousSales!=null&&<div>Prior ({dateLabel(p.previousDate)}): {money(p.previousSales)}</div>}</div>;
}
export function RevenueComparisonChart({data,comparison=true}){
  return <div className="bb-bi-chart" aria-label="Daily gross sales in rupees, current and prior period">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{top:12,right:12,left:0,bottom:4}}>
        <CartesianGrid stroke="#e8edf2" vertical={false}/><XAxis dataKey="label" tick={tick} minTickGap={20} axisLine={false} tickLine={false}/>
        <YAxis width={57} tick={tick} tickFormatter={axisMoney} axisLine={false} tickLine={false} domain={[0,"auto"]}/>
        <Tooltip content={<RevenueTooltip/>}/>
        <Area type="linear" dataKey="sales" stroke={palette.sales} fill="#f5e3e9" strokeWidth={2.5} connectNulls={false} dot={data.length===1} isAnimationActive={false}/>
        {comparison&&<Line type="linear" dataKey="previousSales" stroke={palette.prior} strokeDasharray="5 4" strokeWidth={2} dot={data.length===1} connectNulls={false} isAnimationActive={false}/>}
      </ComposedChart>
    </ResponsiveContainer></div>;
}
export function OrderVolumeChart({data,hourly=false}){
  return <div className="bb-bi-chart" aria-label={hourly?"Orders by hour":"Completed orders by day"}>
    <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{top:12,right:9,left:0,bottom:4}}>
      <CartesianGrid stroke="#e8edf2" vertical={false}/>
      <XAxis dataKey={hourly?"hour":"label"} tick={tick} minTickGap={18} axisLine={false} tickLine={false} tickFormatter={hourly?hourLabel:undefined}/>
      <YAxis width={38} tick={tick} allowDecimals={false} axisLine={false} tickLine={false} domain={[0,"auto"]}/>
      <Tooltip labelFormatter={hourly?hourLabel:undefined} formatter={v=>[count(v),"Orders"]} contentStyle={tooltipStyle}/>
      <Bar dataKey="orders" fill={hourly?palette.hours:palette.orders} radius={[4,4,0,0]} maxBarSize={34} isAnimationActive={false}/>
    </BarChart></ResponsiveContainer></div>;
}
function RankList({rows,name,value,detail}){
  if(!rows.length)return <p className="bb-bi-empty">No activity recorded.</p>;
  const max=Math.max(0,...rows.map(value).map(Number));
  return <div className="bb-bi-ranks">{rows.map((r,i)=><div key={i}><div className="bb-bi-rank-label"><span>{i+1}. {name(r)}</span><strong>{money(value(r))}</strong></div><div className="bb-bi-track"><i style={{width:(max?100*Number(value(r))/max:0)+"%"}}/></div><small>{detail(r)}</small></div>)}</div>;
}
function CompareRows({rows}){
 const max=Math.max(0,...rows.map(r=>finiteNumber(r.amount)??0));
 return <div className="bb-bi-compare">{rows.map((r,i)=><div key={r.label}><div className="bb-bi-rank-label"><span>{r.label}</span><strong>{money(r.amount)}</strong></div><div className="bb-bi-track"><i style={{width:(max?100*Math.max(0,Number(r.amount))/max:0)+"%",background:i===0?"#9e2541":"#94a3b8"}}/></div></div>)}</div>;
}
export function ExecutiveIntelligence(){
 const {analyticsLocationId,locations,analyticsPreset,setAnalyticsPreset,analyticsCustom,setAnalyticsCustom}=usePartner();
 const today=businessToday(),range=resolveRange(analyticsPreset,today,analyticsCustom||resolveRange("last7",today));
 const error=validateRange(range,today);
 const selectPreset=value=>{if(value==="custom")setAnalyticsCustom(range);setAnalyticsPreset(value)};
 const locationId=analyticsLocationId||undefined,params={...range,locationId};
 const current=useQuery({queryKey:["bb-bi-current",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerAnalyticsOverview(params),enabled:!error,retry:false});
 const engagement=useQuery({queryKey:["bb-bi-engagement",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerInsightsOverview(params),enabled:!error,retry:false});
 const data=current.data,s=data?.summary,cmp=data?.comparison,emp=engagement.data?.summary;
 const bridge=revenueBridge(cmp),adoption=employeeOpportunity(emp),peak=peakHour(hourlyBuckets(data?.hourlyDistribution));
 const scope=locations.find(l=>String(l.locationId)===analyticsLocationId)?.locationName||"All authorized locations";
 const salesTitle=bridge?bridge.delta===0?"Sales unchanged":"Sales "+(bridge.delta>0?"up ":"down ")+money(Math.abs(bridge.delta)):"Sales comparison unavailable";
 const salesDetail=bridge?(bridge.volume<0&&bridge.spend<0?"Fewer orders and lower spend":bridge.volume>0&&bridge.spend>0?"More orders and higher spend":bridge.delta===0?"Volume and spend effects offset":"Main factor: "+(bridge.primary==="volume"?"order volume":"average spend")):"Open sales details";
 return <section className="bb-bi bb-mobile-home" aria-label="Business intelligence">
   <div className="bb-mobile-title"><div><h1>Business overview</h1><p>{scope} · {formatRangeLabel(range)}</p></div><InsightFilter icon={CalendarDays} label="Date range" value={analyticsPreset} options={REPORT_PRESETS} onChange={selectPreset}/></div>
   {analyticsPreset==="custom"&&<div className="partner-custom-dates"><input type="date" aria-label="Start date" max={range.endDate} value={range.startDate} onChange={e=>setAnalyticsCustom({...range,startDate:e.target.value})}/><span>to</span><input type="date" aria-label="End date" min={range.startDate} max={today} value={range.endDate} onChange={e=>setAnalyticsCustom({...range,endDate:e.target.value})}/></div>}
   {error&&<p role="alert">{error}</p>}
   {current.isError&&<div role="alert" className="bb-bi-notice">Sales unavailable. <button onClick={()=>current.refetch()}>Retry</button></div>}
   <section className="bb-home-summary" aria-label="Key business metrics">
     <Link to="/partner/performance" search={{section:"sales"}} className="bb-home-revenue"><span>Gross sales</span><div><strong>{money(s?.grossSales)}</strong><Change value={cmp?.salesChangePercent??null} label="vs prior"/></div></Link>
     <div className="bb-home-metric-row">
       <Link to="/partner/performance" search={{section:"orders"}}><span>Orders</span><b>{count(s?.orders)}</b><Change value={cmp?.ordersChangePercent??null} label=""/></Link>
       <Link to="/partner/insights" search={{section:"adoption"}}><span>Adoption</span><b>{percent(adoption?.adoption)}</b><small>{adoption?count(adoption.ordering)+"/"+count(adoption.active):"—"}</small></Link>
       <Link to="/partner/insights" search={{section:"adoption"}}><span>Repeat rate</span><b>{adoption?.ordering>0?percent(emp?.repeatRate):"—"}</b><small>Ordering users</small></Link>
     </div>
   </section>
   <section className="bb-home-highlights" aria-label="Business highlights">
     <h2>Business highlights</h2>
     <Link to="/partner/performance" search={{section:"sales"}} className="bb-home-highlight"><span className={"bb-home-icon "+changeTone(bridge?.delta)}><TrendingUp size={17}/></span><div><b>{salesTitle}</b><small>{salesDetail}</small></div><ChevronRight size={16}/></Link>
     <Link to="/partner/insights" search={{section:"adoption"}} className="bb-home-highlight"><span className="bb-home-icon"><Users size={17}/></span><div><b>{adoption?count(adoption.notOrdering)+" potential customers":"Employee data unavailable"}</b><small>{adoption?"Active employees who did not order":"View employee engagement"}</small></div><ChevronRight size={16}/></Link>
     <Link to="/partner/performance" search={{section:"orders"}} className="bb-home-highlight"><span className="bb-home-icon"><Clock3 size={17}/></span><div><b>{peak?hourLabel(peak.hour)+" peak demand":"Peak demand unavailable"}</b><small>{peak?count(peak.orders)+" orders · "+percent(peak.sharePercent)+" of hourly orders":"View order analytics"}</small></div><ChevronRight size={16}/></Link>
   </section>
   <nav className="bb-home-shortcuts" aria-label="Business shortcuts">
     <Link to="/partner/performance" search={{section:"sales"}}><BarChart3 size={19}/><span>Sales</span></Link>
     <Link to="/partner/insights" search={{section:"adoption"}}><Users size={19}/><span>Employees</span></Link>
     <Link to="/partner/performance" search={{section:"vendors"}}><Store size={19}/><span>Vendors</span></Link>
     <Link to="/partner/finance"><Wallet size={19}/><span>Finance</span></Link>
   </nav>
 </section>;
}
