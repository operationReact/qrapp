import { useState } from "react";
import { partnerFinancePreviewOptions,usePartnerEarns, partnerSettlementsOptions } from "@/query/options/partner-finance";
import { recentPeriods, formatPeriod } from "@/lib/partnerFinance";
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
function ImpactRing({value,label,detail,tone,to,section}){
 const n=finiteNumber(value),valid=n!=null&&n>=0&&n<=100;
 return <Link to={to} search={{section}} className="bb-growth-impact"><svg viewBox="0 0 100 92" role="img" aria-label={label+": "+(valid?percent(n):"Unavailable")}>
 <circle cx="50" cy="45" r="34" fill="none" stroke="#e7ece9" strokeWidth="7"/>
 {valid&&<circle cx="50" cy="45" r="34" fill="none" stroke={tone} strokeWidth="7" pathLength="100" strokeDasharray={n+" 100"} strokeLinecap={n===0?"butt":"round"} transform="rotate(-90 50 45)"/>}
 <text x="50" y="50" textAnchor="middle" fontSize="18" fontWeight="750" fill="#233730">{valid?percent(n):"—"}</text></svg><b>{label}</b><small>{detail}</small></Link>;
}
export function ExecutiveIntelligence(){
 const {analyticsLocationId,locations,analyticsPreset,setAnalyticsPreset,analyticsCustom,setAnalyticsCustom}=usePartner();
 const today=businessToday(),range=resolveRange(analyticsPreset,today,analyticsCustom||resolveRange("last7",today));
 const error=validateRange(range,today), selectPreset=value=>{if(value==="custom")setAnalyticsCustom(range);setAnalyticsPreset(value)};
 const locationId=analyticsLocationId||undefined,params={...range,locationId};
 const current=useQuery({queryKey:["bb-bi-current",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerAnalyticsOverview(params),enabled:!error,retry:false});
 const engagement=useQuery({queryKey:["bb-bi-engagement",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerInsightsOverview(params),enabled:!error,retry:false});
 const periods=recentPeriods(3,today),earns=usePartnerEarns(),preview=useQuery({...partnerFinancePreviewOptions(periods[0]),enabled:earns}),settlements=useQuery({...partnerSettlementsOptions({page:0,size:12}),enabled:earns});
 const p=preview.data,commission=p?.agreementCoverage===true?finiteNumber(p.commissionAmount):null;
 const historic=periods.slice(1).map(period=>({period,row:(settlements.data?.content||[]).find(r=>r.period===period&&r.status!=="VOID"&&r.status!=="DRAFT")}));
 const data=current.data,s=data?.summary,cmp=data?.comparison,emp=engagement.data?.summary;
 const bridge=revenueBridge(cmp),adoption=employeeOpportunity(emp);
 const scope=locations.find(l=>String(l.locationId)===analyticsLocationId)?.locationName||"All authorized locations";
 return <section className="bb-bi bb-mobile-home bb-growth-home" aria-label="Partner growth">
   <div className="bb-mobile-title"><div><h1>Partner growth</h1><p>{scope}</p></div></div>
   {earns&&<Link to="/partner/finance" className="bb-growth-earnings" aria-label="View earnings details">
     <div className="bb-growth-earnings-top"><span><Wallet size={15}/> Your commission</span><span>{formatPeriod(periods[0])} <ChevronRight size={15}/></span></div>
     <strong>{preview.isLoading?"…":money(commission)}</strong>
     <small>{preview.isError?"Commission preview unavailable":p?.agreementCoverage===false?"No agreement covers this period":commission==null?"Commission not available":"Month-to-date preview · not a payout"}</small>
     <div className="bb-growth-history">{historic.map(({period,row})=><div key={period}><span>{formatPeriod(period)}</span><b>{settlements.isLoading?"…":money(row?.commissionAmount)}</b><small>{settlements.isError?"Unavailable":row?String(row.status).toLowerCase():"No recorded settlement"}</small></div>)}</div>
     <span className="bb-growth-scope">Partner-wide · all authorized locations</span>
   </Link>}
   <div className="bb-growth-section-title"><div><h2>Workplace impact</h2><p>{formatRangeLabel(range)}</p></div><InsightFilter icon={CalendarDays} label="Date range" value={analyticsPreset} options={REPORT_PRESETS} onChange={selectPreset}/></div>
   {analyticsPreset==="custom"&&<div className="partner-custom-dates"><input type="date" aria-label="Start date" max={range.endDate} value={range.startDate} onChange={e=>setAnalyticsCustom({...range,startDate:e.target.value})}/><span>to</span><input type="date" aria-label="End date" min={range.startDate} max={today} value={range.endDate} onChange={e=>setAnalyticsCustom({...range,endDate:e.target.value})}/></div>}
   {error&&<p role="alert">{error}</p>}
   <div className="bb-growth-impact-grid">
     <ImpactRing label="Employee adoption" value={adoption?.adoption} detail={adoption?count(adoption.ordering)+" of "+count(adoption.active)+" employees":"Data unavailable"} tone="#37836b" to="/partner/insights" section="adoption"/>
     <ImpactRing label="Repeat customers" value={adoption?.ordering>0?emp?.repeatRate:null} detail="Of ordering employees" tone="#547ca0" to="/partner/insights" section="retention"/>
   </div>
   <Link to="/partner/insights" search={{section:"adoption"}} className="bb-growth-opportunity"><span className="bb-growth-light"><Users size={19}/></span><div><small>Growth opportunity</small><b>{adoption?count(adoption.notOrdering)+" employees":"Participation unavailable"}</b><p>{adoption?adoption.notOrdering>0?"Did not order this period. Encourage them to try the service.":"All active employees ordered this period.":"View employee engagement for details."}</p></div><ChevronRight size={16}/></Link>
   <Link to="/partner/performance" search={{section:"sales"}} className="bb-growth-sales"><div><small>Food court sales · selected period</small><b>{money(s?.grossSales)}</b><span>{count(s?.orders)} completed orders{bridge&&bridge.delta!==0?" · "+(bridge.delta<0?"down ":"up ")+money(Math.abs(bridge.delta)):""}</span></div><Change value={cmp?.salesChangePercent??null} label=""/><ChevronRight size={15}/></Link>
   {current.isError&&<p role="alert" className="bb-bi-notice">Sales unavailable. <button onClick={()=>current.refetch()}>Retry</button></p>}
 </section>;
}
