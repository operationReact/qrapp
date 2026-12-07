import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Wallet,Cloud,Sparkles,RefreshCw,ChevronDown } from "lucide-react";
import { apiClient } from "@/services";
import "@/styles/admin-cost-expenses.css";
const usd=value=>value==null?"Not recorded":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:4}).format(Number(value));
const labels={MENU_BATCH:"Bulk menu images",MENU_DIRECT:"Menu generation",MENU_PREVIEW:"Menu previews",CATEGORY_PREVIEW:"Category previews",SHARED_PRODUCT:"Shared product images",CAMPAIGN_PREVIEW:"Campaign images",UNATTRIBUTED:"Unattributed"};
export default function CostCenterPanel({locationId,locations=[]}){
 const [period,setPeriod]=useState("month");const [scope,setScope]=useState(null);
 const effective=scope===null?(locationId==null?"all":String(locationId)):scope;
 const selected=effective==="all"?null:Number(effective);
 const q=useQuery({queryKey:["admin-cost-center",selected,period],queryFn:()=>apiClient.get("/admin/cost-center",{params:{...(selected==null?{}:{locationId:selected}),period}}).then(r=>r.data),staleTime:60000,refetchInterval:60000});
 const d=q.data,a=d?.ai||{},aws=d?.aws||{},month=period==="previous"?aws.previous:aws.current;
 const status=month?.status||aws.status;
 const known=status==="AVAILABLE"&&month?.totalUsd!=null;
 const locationRows=[...locations.filter(l=>l.id!=null&&(selected==null||Number(l.id)===selected)).map(l=>d?.locations?.find(r=>Number(r.location_id)===Number(l.id))||{location_id:l.id,location_name:l.name,responses:0,attempts:0,uncertain:0,output_estimate_usd:null}),...(d?.locations||[]).filter(r=>r.location_id==null||!locations.some(l=>String(l.id)===String(r.location_id)))];
 return <section className="adp-cost-panel" aria-label="Cost overview">
  <div className="adp-cost-header"><span className="adp-cost-icon"><Wallet size={20}/></span><div><h2>Cost overview</h2><p>Location expenses and technology spend</p></div><button aria-label="Refresh costs" onClick={()=>q.refetch()} disabled={q.isFetching}><RefreshCw size={16}/></button></div>
  <div className="adp-cost-filters"><label>Location<select aria-label="Location" value={effective} onChange={e=>setScope(e.target.value)}><option value="all">All locations</option>{locations.filter(l=>l.id!=null).map(l=><option key={l.id} value={String(l.id)}>{l.name}</option>)}</select></label><label>AI usage period<select aria-label="AI usage period" value={period} onChange={e=>setPeriod(e.target.value)}><option value="today">Today (UTC)</option><option value="7d">Last 7 days</option><option value="month">This month</option><option value="previous">Previous month</option></select></label></div>
  {q.isLoading?<p className="adp-cost-note">Loading recorded costs…</p>:q.isError?<p role="alert" className="adp-cost-note">Cost data unavailable. <button onClick={()=>q.refetch()}>Retry</button></p>:<>
   <div className="adp-cost-grid">
    <div className="adp-cost-tile"><div><Sparkles size={17}/> AI image output estimate</div><strong>{usd(a.output_estimate_usd)}</strong><small>{a.responses||0} provider responses · {a.attempts||0} dispatched attempts</small></div>
    <div className="adp-cost-tile"><div><Cloud size={17}/> Shared AWS infrastructure</div><strong>{known?usd(month.totalUsd):"Pending"}</strong><small>{month?.from?month.from.slice(0,7):(period==="previous"?"Previous month":"Current month")} · all Bro & Bro locations</small></div>
   </div>
   <p className="adp-cost-note">AI figures are output estimates, not invoices. Input tokens, taxes and unpriced responses are excluded. AWS is a shared application cost; it is not charged in full to each location. AWS period is monthly regardless of AI day filter.</p>
   <div className="adp-cost-mini"><div><strong>{a.input_tokens??"—"}</strong><small>Input tokens reported</small></div><div><strong>{a.output_tokens??"—"}</strong><small>Output tokens reported</small></div><div><strong>{(a.uncertain||0)+(a.unpriced||0)}</strong><small>Uncertain / unpriced</small></div></div>
   <details className="adp-cost-details" open><summary>Location breakdown <ChevronDown size={15}/></summary>
    {locationRows.length?locationRows.map(l=><div className="adp-cost-row" key={l.location_id??"shared"}><div><strong>{l.location_name}</strong><small>{l.responses} responses · {l.uncertain} uncertain</small></div><strong>{usd(l.output_estimate_usd)}</strong></div>):<p className="adp-cost-note">No tracked image requests in this period.</p>}
   </details>
   <details className="adp-cost-details"><summary>AWS services · shared <ChevronDown size={15}/></summary>
    {known?Object.entries(month.services||{}).sort((a,b)=>Number(b[1])-Number(a[1])).map(([name,value])=><div className="adp-cost-row" key={name}><span>{name}</span><strong>{usd(value)}</strong></div>):<p className="adp-cost-note">{month?.reason||aws.reason||"Application allocation not yet available."}</p>}
    <p className="adp-cost-note">Billing snapshot: {aws.collectedAt?new Date(aws.collectedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"Not available"} · provisional, excludes unallocated account charges.</p>
   </details>
   <details className="adp-cost-details"><summary>AI cost by activity <ChevronDown size={15}/></summary>{d.operations?.map(o=><div key={o.operation} className="adp-cost-row"><div><strong>{labels[o.operation]||o.operation}</strong><small>{o.attempts} attempts · {o.rejected} rejected</small></div><strong>{usd(o.output_estimate_usd)}</strong></div>)}</details>
   <details className="adp-cost-details"><summary>Recent 50 requests <ChevronDown size={15}/></summary>{d.recentAttempts?.map(r=><div key={r.id} className="adp-cost-row"><div><strong>{labels[r.operation]||r.operation} {r.subject_id!=null?"#"+r.subject_id:""}</strong><small>{r.state} · {r.model} · {new Date(r.started_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</small></div><strong>{usd(r.output_estimate_usd)}</strong></div>)}</details>
   <p className="adp-cost-note">Tracking started {d.trackingSince?new Date(d.trackingSince).toLocaleDateString("en-IN"):"at deployment"}. Historical API charges, rent, payroll, procurement and other provider bills are not included yet.</p>
  </>}
 </section>
}
