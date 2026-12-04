import { shiftDate } from "./partnerReports.js";

export const finiteNumber = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
export const count = value => finiteNumber(value) == null ? "—" : new Intl.NumberFormat("en-IN",{maximumFractionDigits:0}).format(Number(value));
export const money = value => finiteNumber(value) == null ? "—" : new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value));
export const percent = value => finiteNumber(value) == null ? "—" : new Intl.NumberFormat("en-IN",{maximumFractionDigits:2}).format(Number(value))+"%";
export const signedPercent = value => finiteNumber(value) == null ? "No prior data" : (Number(value)>0?"+":"")+percent(value);
export const axisMoney = value => {
  const n=Number(value);
  if(Math.abs(n)>=10000000)return "₹"+Number((n/10000000).toFixed(1))+"Cr";
  if(Math.abs(n)>=100000)return "₹"+Number((n/100000).toFixed(1))+"L";
  if(Math.abs(n)>=1000)return "₹"+Number((n/1000).toFixed(1))+"k";
  return "₹"+n;
};
export const dateLabel = date => new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"));
export const hourLabel = hour => {
  const h=Number(hour);
  return Number.isInteger(h)&&h>=0&&h<24 ? (h%12||12)+(h<12?" AM":" PM") : "—";
};
export function periodDays(range){
  return Math.round((Date.parse(range.endDate+"T12:00:00Z")-Date.parse(range.startDate+"T12:00:00Z"))/86400000)+1;
}
export function previousRange(range){
  const days=periodDays(range);
  return {startDate:shiftDate(range.startDate,-days),endDate:shiftDate(range.startDate,-1)};
}
// Missing points stay null, never fabricated zeroes. Pair by elapsed day, not calendar label.
export function alignedTrend(current=[],prior=[],range){
  const a=new Map(current.map(p=>[p.date,p])), b=new Map(prior.map(p=>[p.date,p]));
  const days=periodDays(range), before=previousRange(range);
  return Array.from({length:Math.max(0,Math.min(days,366))},(_,i)=>{
    const date=shiftDate(range.startDate,i),previousDate=shiftDate(before.startDate,i);
    return {date,previousDate,label:dateLabel(date),sales:finiteNumber(a.get(date)?.sales),
      orders:finiteNumber(a.get(date)?.orders),previousSales:finiteNumber(b.get(previousDate)?.sales)};
  });
}
export function strongestDay(trend=[]){
  return trend.filter(p=>finiteNumber(p.sales)>0).reduce((best,p)=>!best||Number(p.sales)>Number(best.sales)?p:best,null);
}
export function peakHour(rows=[]){
  return rows.filter(p=>finiteNumber(p.orders)>0).reduce((best,p)=>!best||Number(p.orders)>Number(best.orders)?p:best,null);
}
export function orderMix(rows=[]){
  const known=rows.filter(r=>finiteNumber(r.orders)!=null&&Number(r.orders)>=0);
  const total=known.reduce((sum,r)=>sum+Number(r.orders),0);
  const cancelled=known.filter(r=>r.status==="CANCELLED").reduce((sum,r)=>sum+Number(r.orders),0);
  return {total,cancelled,cancelRate:total>0?100*cancelled/total:null,rows:known.map(r=>({...r,share:total>0?100*Number(r.orders)/total:0}))};
}
export function changeTone(value){
  return finiteNumber(value)==null||Number(value)===0?"neutral":Number(value)>0?"positive":"negative";
}

/** Normalize legacy weekday/hour responses as well as the corrected hour-only API. */
export function hourlyBuckets(rows=[]){
  const buckets=new Map();
  for(const row of rows){
    const h=finiteNumber(row.hour),n=finiteNumber(row.orders);
    if(h==null||!Number.isInteger(h)||h<0||h>23||n==null||n<0)continue;
    const b=buckets.get(h)||{hour:h,orders:0,sales:0};
    b.orders+=n;b.sales+=finiteNumber(row.sales)??0;buckets.set(h,b);
  }
  const total=[...buckets.values()].reduce((sum,b)=>sum+b.orders,0);
  return [...buckets.values()].sort((a,b)=>a.hour-b.hour).map(b=>({...b,sharePercent:total>0?100*b.orders/total:null}));
}
export function employeeOpportunity(emp){
  const active=finiteNumber(emp?.activeEmployees),ordering=finiteNumber(emp?.orderingEmployees);
  if(active==null||ordering==null||active<0||ordering<0||ordering>active)return null;
  return {active,ordering,notOrdering:active-ordering,adoption:active>0?100*ordering/active:null};
}
/** Exact revenue bridge where gross sales and orders are comparable. Never infer external causes. */
export function revenueBridge(cmp){
  const currentSales=finiteNumber(cmp?.currentSales),previousSales=finiteNumber(cmp?.previousSales),
    currentOrders=finiteNumber(cmp?.currentOrders),previousOrders=finiteNumber(cmp?.previousOrders);
  if([currentSales,previousSales,currentOrders,previousOrders].some(v=>v==null||v<0)||!currentOrders||!previousOrders)return null;
  const previousAov=previousSales/previousOrders,currentAov=currentSales/currentOrders;
  const volume=(currentOrders-previousOrders)*previousAov,spend=currentOrders*(currentAov-previousAov);
  const delta=currentSales-previousSales;
  return {currentSales,previousSales,currentOrders,previousOrders,delta,volume,spend,
    primary:Math.abs(volume)>=Math.abs(spend)?"volume":"spend"};
}
export function signedMoney(value){return finiteNumber(value)==null?"—":(Number(value)>0?"+":Number(value)<0?"−":"")+money(Math.abs(Number(value)));}
