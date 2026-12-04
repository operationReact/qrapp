import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, TrendingUp, Users, Clock3, Wallet, Store, CircleAlert, CheckCircle2 } from "lucide-react";
import { usePartner } from "@/context/PartnerContext";
import { getPartnerAnalyticsOverview, getPartnerInsightsOverview, getPartnerFinanceSummary } from "@/services/partner-portal-service";
import { businessToday, resolveRange, formatRangeLabel, REPORT_PRESETS } from "@/lib/partnerReports";
import { alignedTrend, previousRange, periodDays, strongestDay, peakHour, orderMix, finiteNumber, money, count, percent, signedPercent, axisMoney, dateLabel, hourLabel, changeTone } from "@/lib/partnerExecutive";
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
export function ExecutiveIntelligence(){
  const {analyticsLocationId,locations}=usePartner();
  const [preset,setPreset]=useState("last7");
  const range=resolveRange(preset,businessToday());
  const prior=previousRange(range), locationId=analyticsLocationId||undefined;
  const params={...range,locationId};
  const current=useQuery({queryKey:["bb-bi-current",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerAnalyticsOverview(params),retry:false});
  const previous=useQuery({queryKey:["bb-bi-prior",locationId,prior.startDate,prior.endDate],queryFn:()=>getPartnerAnalyticsOverview({...prior,locationId}),retry:false});
  const engagement=useQuery({queryKey:["bb-bi-engagement",locationId,range.startDate,range.endDate],queryFn:()=>getPartnerInsightsOverview(params),retry:false});
  const finance=useQuery({queryKey:["bb-bi-finance"],queryFn:getPartnerFinanceSummary,retry:false});
  const data=current.data, s=data?.summary, cmp=data?.comparison, emp=engagement.data?.summary;
  const trend=alignedTrend(data?.trend,previous.data?.trend,range);
  const hasTrend=trend.some(p=>p.sales!=null||p.orders!=null);
  const hasPrior=previous.isSuccess&&Number(previous.data?.summary?.grossSales)>0&&trend.some(p=>p.previousSales!=null);
  const best=strongestDay(data?.trend), peak=peakHour(data?.hourlyDistribution), mix=orderMix(data?.orderStatus);
  const top=[...(data?.topItems||[])].sort((a,b)=>Number(b.revenue)-Number(a.revenue)).slice(0,3);
  const vendors=[...(data?.vendors||[])].sort((a,b)=>Number(b.sales)-Number(a.sales)).slice(0,3);
  const scope=locations.find(l=>String(l.locationId)===analyticsLocationId)?.locationName||"All authorized locations";
  const insights=[];
  if(finiteNumber(cmp?.salesChangePercent)!=null&&Number(cmp.salesChangePercent)!==0){
    const v=Number(cmp.salesChangePercent),o=finiteNumber(cmp.ordersChangePercent),a=finiteNumber(cmp.aovChangePercent);
    insights.push({title:"Sales "+(v>0?"increased":"decreased")+" "+percent(Math.abs(v)),body:(o==null?"Order comparison unavailable.":"Orders "+signedPercent(o)+".")+(a==null?"":" Average order value "+signedPercent(a)+".")+" "+(v<0?"Review volume and spend before choosing an action.":"Review which items and service periods contributed."),tone:v<0?"negative":"positive"});
  }
  if(peak)insights.push({title:hourLabel(peak.hour)+" is the busiest hour",body:count(peak.orders)+" orders"+(finiteNumber(peak.sharePercent)!=null?" ("+percent(peak.sharePercent)+" of hourly orders)":"")+". Review staffing and vendor preparation before this window."});
  if(best)insights.push({title:"Highest recorded sales: "+dateLabel(best.date),body:money(best.sales)+" in gross sales; "+count(best.orders)+" completed orders."});
  if(emp&&Number(emp.activeEmployees)>0)insights.push({title:"Employee adoption: "+percent(emp.orderingRate),body:count(emp.orderingEmployees)+" of "+count(emp.activeEmployees)+" active employees ordered. "+(finiteNumber(emp.repeatRate)!=null?percent(emp.repeatRate)+" of ordering employees repeated.":"Repeat rate unavailable.")});
  return <section className="bb-bi" aria-label="Business intelligence">
    <div className="bb-bi-heading"><div><p className="bb-bi-eyebrow">Executive intelligence</p><h2>Business performance</h2><p>{scope} · {formatRangeLabel(range)} · IST</p></div><InsightFilter icon={CalendarDays} label="Date range" value={preset} options={REPORT_PRESETS.filter(([key])=>key!=="custom")} onChange={setPreset}/></div>
    {current.isError?<div role="alert" className="bb-bi-notice">Performance data unavailable. <button onClick={()=>current.refetch()}>Retry</button></div>:null}
    <div className="bb-bi-kpis">
      <Metric label="Gross sales" value={money(s?.grossSales)} change={cmp?.salesChangePercent??null}/>
      <Metric label="Completed orders" value={count(s?.orders)} change={cmp?.ordersChangePercent??null}/>
      <Metric label="Average order value" value={Number(s?.orders)>0?money(s.averageOrderValue):"—"} change={cmp?.aovChangePercent??null}/>
      <Metric label="Orders / day" value={s?count(Number(s.orders)/periodDays(range)):"—"} detail={periodDays(range)+" calendar days"}/>
    </div>
    <div className="bb-bi-grid">
      <Panel title="Revenue trend" eyebrow="Sales · INR" wide action={<Detail to="/partner/performance">Performance</Detail>}>
        <div className="bb-bi-legend"><span><i style={{background:palette.sales}}/>Current period</span>{hasPrior&&<span><i className="prior"/>Prior period</span>}</div>
        <ChartState query={current} hasData={hasTrend}><RevenueComparisonChart data={trend} comparison={hasPrior}/></ChartState>
        <div className="bb-bi-foot">{hasPrior?"Compared with "+formatRangeLabel(prior):previous.isLoading?"Loading comparison…":"Prior-period comparison unavailable."}{best&&<span>Best day: {dateLabel(best.date)} · {money(best.sales)}</span>}</div>
      </Panel>
      <Panel title="Order volume" eyebrow="Demand · completed orders"><ChartState query={current} hasData={hasTrend}><OrderVolumeChart data={trend}/></ChartState></Panel>
      <Panel title="Hourly demand" eyebrow="Operations · IST" action={peak&&<span className="bb-bi-tag">Peak {hourLabel(peak.hour)}</span>}><ChartState query={current} hasData={Boolean(peak)}><OrderVolumeChart data={data?.hourlyDistribution||[]} hourly/></ChartState><p className="bb-bi-foot">Orders by hour across the selected period.</p></Panel>
      <Panel title="What the numbers mean" eyebrow="Decision support" wide>
        {insights.length?<div className="bb-bi-insights">{insights.map((i,n)=><article key={n}><span className={"bb-bi-insight-icon "+(i.tone||"neutral")}>{i.tone==="negative"?<CircleAlert size={17}/>:<TrendingUp size={17}/>}</span><div><strong>{i.title}</strong><p>{i.body}</p></div></article>)}</div>:<p className="bb-bi-empty">Insights appear when sufficient source data is available.</p>}
      </Panel>
      <Panel title="Employee engagement" eyebrow="Workplace adoption" action={<Detail to="/partner/insights">Insights</Detail>}>
        {engagement.isError?<p className="bb-bi-empty">Employee insights unavailable. <button onClick={()=>engagement.refetch()}>Retry</button></p>:<><div className="bb-bi-mini-grid"><Metric label="Active employees" value={count(emp?.activeEmployees)} detail="With location access"/><Metric label="Ordering employees" value={count(emp?.orderingEmployees)} detail="Completed an order"/><Metric label="Ordering rate" value={Number(emp?.activeEmployees)>0?percent(emp.orderingRate):"—"} detail="Share of active employees"/><Metric label="Repeat rate" value={Number(emp?.orderingEmployees)>0?percent(emp.repeatRate):"—"} detail="Of ordering employees"/></div>{Number(emp?.activeEmployees)>0&&finiteNumber(emp.orderingRate)!=null&&<div className="bb-bi-adoption"><span>Adoption</span><div className="bb-bi-track"><i style={{width:Math.min(100,Math.max(0,Number(emp.orderingRate)))+"%"}}/></div></div>}</>}
      </Panel>
      <Panel title="Order status mix" eyebrow="Operational health" action={<Detail to="/partner/orders">Orders</Detail>}>
        {mix.total>0?<><div className="bb-bi-mix" aria-label="Order status distribution">{mix.rows.map((r,i)=><i key={r.status} style={{width:r.share+"%",background:r.status==="COMPLETED"?"#43836b":r.status==="CANCELLED"?"#a52b46":["#93a7b9","#cf9c53","#64748b"][i%3]}}/>)}</div><div className="bb-bi-statuses">{mix.rows.map(r=><div key={r.status}><span>{r.status.replaceAll("_"," ").toLowerCase()}</span><strong>{count(r.orders)} · {percent(r.share)}</strong></div>)}</div><p className="bb-bi-foot">Cancellation rate: {percent(mix.cancelRate)} of {count(mix.total)} recorded status orders.</p></>:<p className="bb-bi-empty">No order status data.</p>}
      </Panel>
      <Panel title="Best-selling menu items" eyebrow="Gross item revenue" action={<Detail to="/partner/performance">Menu analysis</Detail>}><RankList rows={top} name={r=>r.item} value={r=>r.revenue} detail={r=>count(r.unitsSold)+" units · "+(r.vendor||"Vendor unavailable")}/></Panel>
      <Panel title="Vendor contribution" eyebrow="Sales by vendor" action={<Detail to="/partner/performance">Vendors</Detail>}><RankList rows={vendors} name={r=>r.vendor} value={r=>r.sales} detail={r=>count(r.orders)+" orders"}/></Panel>
      <Panel title="Settlement position" eyebrow="All-time · partner-wide" wide action={<Detail to="/partner/finance">Finance</Detail>}>
        {finance.isError?<p className="bb-bi-empty">Finance summary unavailable. <button onClick={()=>finance.refetch()}>Retry</button></p>:<div className="bb-bi-mini-grid bb-bi-finance"><Metric label="Outstanding payable" value={money(finance.data?.outstandingPayable)} detail="Approved, awaiting payment"/><Metric label="Paid settlements" value={money(finance.data?.totalPaid)} detail="Recorded payouts"/></div>}
        <p className="bb-bi-foot">Finance figures are partner-level balances, not restricted to the date filter.</p>
      </Panel>
    </div>
  </section>;
}
