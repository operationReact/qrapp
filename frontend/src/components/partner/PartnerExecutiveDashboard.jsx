import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, TrendingUp, Users, Clock3, Wallet, Store, CircleAlert, CheckCircle2 } from "lucide-react";
import { usePartner } from "@/context/PartnerContext";
import { getPartnerAnalyticsOverview, getPartnerInsightsOverview, getPartnerFinanceSummary } from "@/services/partner-portal-service";
import { businessToday, resolveRange, formatRangeLabel, REPORT_PRESETS } from "@/lib/partnerReports";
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
 const {analyticsLocationId,locations}=usePartner();
 const [preset,setPreset]=useState("last7");
 const range=resolveRange(preset,businessToday());
 const locationId=analyticsLocationId||undefined,params={...range,locationId};
 const current=useQuery({queryKey:["bb-bi-current",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerAnalyticsOverview(params),retry:false});
 const engagement=useQuery({queryKey:["bb-bi-engagement",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerInsightsOverview(params),retry:false});
 const finance=useQuery({queryKey:["bb-bi-finance"],queryFn:getPartnerFinanceSummary,retry:false});
 const data=current.data,s=data?.summary,cmp=data?.comparison,emp=engagement.data?.summary;
 const bridge=revenueBridge(cmp),adoption=employeeOpportunity(emp),peak=peakHour(hourlyBuckets(data?.hourlyDistribution)),mix=orderMix(data?.orderStatus),best=strongestDay(data?.trend);
 const top=[...(data?.topItems||[])].sort((a,b)=>Number(b.revenue)-Number(a.revenue)).slice(0,3);
 const scope=locations.find(l=>String(l.locationId)===analyticsLocationId)?.locationName||"All authorized locations";
 const change=finiteNumber(cmp?.salesChangePercent);
 const salesHeadline=change==null?"Revenue comparison unavailable":change===0?"Revenue is unchanged":"Revenue "+(change>0?"increased ":"declined ")+percent(Math.abs(change));
 const direction=bridge?.delta<0?"decline":"increase";
 const driver=bridge?.primary==="volume"?"order volume":"average order spend";
 const action=bridge?.delta<0?(bridge.volume<0&&bridge.spend<0?"Review both ordering frequency and average basket value.":bridge.primary==="volume"?"Review employee ordering frequency and demand.":"Review basket value and menu mix."):"Monitor ordering frequency and average spend.";
 const repeat=finiteNumber(emp?.repeatRate);
 return <section className="bb-bi bb-insight-first" aria-label="Business intelligence">
   <div className="bb-bi-heading"><div><h2>Business at a glance</h2><p>{scope} · {formatRangeLabel(range)}</p></div><InsightFilter icon={CalendarDays} label="Date range" value={preset} options={REPORT_PRESETS.filter(([key])=>key!=="custom")} onChange={setPreset}/></div>
   {current.isError&&<div role="alert" className="bb-bi-notice">Sales data unavailable. <button onClick={()=>current.refetch()}>Retry</button></div>}
   <div className="bb-bi-kpis">
     <Metric label="Gross sales" value={money(s?.grossSales)} change={cmp?.salesChangePercent??null}/>
     <Metric label="Completed orders" value={count(s?.orders)} change={cmp?.ordersChangePercent??null}/>
     <Metric label="Employee adoption" value={percent(adoption?.adoption)} detail={adoption?count(adoption.ordering)+" of "+count(adoption.active)+" employees":"Data unavailable"}/>
     <Metric label="Repeat customers" value={adoption?.ordering>0?percent(repeat):"—"} detail="Of ordering employees"/>
   </div>
   <div className="bb-bi-grid">
     <Panel title={salesHeadline} eyebrow="Revenue · What changed" wide action={<Detail to="/partner/performance">Detailed trends</Detail>}>
       {bridge&&<><CompareRows rows={[{label:"Current period",amount:bridge.currentSales},{label:"Previous period",amount:bridge.previousSales}]}/>
       <div className="bb-bi-matrix"><div><span>Revenue difference</span><strong className={"bb-bi-change "+changeTone(bridge.delta)}>{signedMoney(bridge.delta)}</strong></div><div><span>Order volume effect</span><strong>{signedMoney(bridge.volume)}</strong></div><div><span>Average spend effect</span><strong>{signedMoney(bridge.spend)}</strong></div></div>
       <p className="bb-bi-explanation">{bridge.delta===0?"Revenue is unchanged; order volume and spend effects are shown above.": "The "+direction+" is primarily associated with "+driver+". "+action} <span>These are arithmetic contributions, not proof of underlying causes.</span></p></>}
       {!bridge&&<p className="bb-bi-empty">Comparable sales and completed order totals are needed to explain the change.</p>}
       <div className="bb-bi-inline"><span>Average order value <b>{Number(s?.orders)>0?money(s.averageOrderValue):"—"}</b></span><span>Change <b>{signedPercent(cmp?.aovChangePercent)}</b></span>{best&&<span>Best day <b>{dateLabel(best.date)} · {money(best.sales)}</b></span>}</div>
     </Panel>
     <Panel title="Employee opportunity" eyebrow="Engagement" action={<Detail to="/partner/insights">Details</Detail>}>
       {adoption?<><div className="bb-bi-opportunity"><strong>{count(adoption.notOrdering)}</strong><span>active employees did not order this period</span></div><div className="bb-bi-track"><i style={{width:(adoption.adoption??0)+"%",background:"#43836b"}}/></div><div className="bb-bi-inline"><span>Ordered <b>{count(adoption.ordering)}</b></span><span>Did not order <b>{count(adoption.notOrdering)}</b></span></div><p className="bb-bi-explanation">{adoption.notOrdering>0?"Opportunity: promote discovery and first orders among non-ordering employees.":"All active employees ordered in this period."}</p></>:<p className="bb-bi-empty">Employee participation data unavailable.</p>}
     </Panel>
     <Panel title="Service performance" eyebrow="Operations" action={<Detail to="/partner/performance">Details</Detail>}>
       <div className="bb-bi-matrix"><div><span>Peak hour (IST)</span><strong>{peak?hourLabel(peak.hour):"—"}</strong><small>{peak?count(peak.orders)+" orders · "+percent(peak.sharePercent)+" of hourly orders":"No recorded demand"}</small></div><div><span>Cancelled orders</span><strong>{mix.total?percent(mix.cancelRate):"—"}</strong><small>{mix.total?count(mix.cancelled)+" of "+count(mix.total)+" orders":"No status data"}</small></div></div>
       <p className="bb-bi-explanation">{peak?"Plan vendor staffing before "+hourLabel(peak.hour)+". ":""}{mix.cancelled>0?"Review cancellation reasons; the cause is not available from these totals.":mix.total>0?"No cancellations recorded.":""}</p>
     </Panel>
     <Panel title="Top menu items" eyebrow="Ranked by item revenue" action={<Detail to="/partner/performance">Details</Detail>}><RankList rows={top} name={r=>r.item} value={r=>r.revenue} detail={r=>count(r.unitsSold)+" units"}/></Panel>
     <Panel title="Partner settlements" eyebrow="All-time · partner-wide" action={<Detail to="/partner/finance">Finance</Detail>}>
       {finance.isError?<p className="bb-bi-empty">Settlement data unavailable. <button onClick={()=>finance.refetch()}>Retry</button></p>:<div className="bb-bi-matrix"><div><span>Approved, unpaid</span><strong>{money(finance.data?.outstandingPayable)}</strong></div><div><span>Recorded payouts</span><strong>{money(finance.data?.totalPaid)}</strong></div></div>}
       <p className="bb-bi-foot">Recorded settlements only, not estimated commission or date-filtered revenue.</p>
     </Panel>
   </div>
 </section>;
}
