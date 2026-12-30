import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getMenuImageBatch,startMenuImageBatch,controlMenuImageBatch } from "@/services/menu-service";
import { Sparkles } from "lucide-react";
import { CaretRightIcon, SparkleIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import "@/styles/expense-khata.css";
import "@/styles/admin-screens.css";
const terminal=["DONE","FAILED","SKIPPED","CANCELLED"];
const active=(job)=>job && (["RUNNING","PAUSED"].includes(job.state)||job.counts?.RUNNING>0);
const labels={PENDING:"Waiting",RUNNING:"Making now",WAITING:"Trying again soon",DONE:"Made",FAILED:"Failed",SKIPPED:"Skipped",CANCELLED:"Stopped"};
const money=(v)=>v==null?"unknown":Number(v)<.01?"under $0.01":"$"+Number(v).toFixed(2);
const photos=n=>`${n} ${n===1?"photo":"photos"}`;
export default function MenuImageBatchPanel({locationId,enabled=true,compact=false,onOpen,missing=[]}){
 const qc=useQueryClient();
 const [filter,setFilter]=useState("ALL");
 const [asking,setAsking]=useState(null); // null | "probe" | "cancel"
 const [now,setNow]=useState(()=>Date.now());
 const key=["menu-image-batch",locationId];
 const query=useQuery({queryKey:key,queryFn:()=>getMenuImageBatch(locationId),enabled:enabled&&!!locationId,refetchInterval:q=>active(q.state.data?.job)?3000:10000,staleTime:2000});
 const data=query.data;const job=data?.job;const counts=job?.counts||{};const items=data?.items||[];
 const total=job?.total||0;const done=terminal.reduce((n,s)=>n+(counts[s]||0),0);
 const pct=total?Math.round(done*100/total):0;
 const running=active(job);
 useEffect(()=>{if(!enabled||!running)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[enabled,running]);
 useEffect(()=>{if(job){qc.invalidateQueries({queryKey:["menu",locationId]});qc.invalidateQueries({queryKey:["menu-image-generation-summary",locationId]});}},[job?.id,counts.DONE,counts.SKIPPED,job?.state,locationId,qc]);
 const update=(result)=>{const resultKey=["menu-image-batch",result.locationId];qc.setQueryData(resultKey,result);qc.invalidateQueries({queryKey:resultKey});};
 const start=useMutation({mutationFn:id=>startMenuImageBatch(id),onSuccess:update,onError:()=>toast.error("Could not start image batch. Refresh before retrying.")});
 const control=useMutation({mutationFn:({locationId,batchId,action})=>controlMenuImageBatch(locationId,batchId,action),onSuccess:update,onError:()=>toast.error("Could not update image batch.")});
 const busy=start.isPending||control.isPending;
 const waitUntil=data?.nextRequestAt?new Date(data.nextRequestAt).getTime():0;
 const wait=Math.max(0,Math.ceil((waitUntil-now)/1000));
 const current=items.find(i=>i.state==="RUNNING");
 if(compact)return <><button type="button" className="bb-catalog-secondary bb-catalog-generate" onClick={onOpen}><Sparkles size={15}/>Image studio</button><span className="bb-catalog-progress" role="status">{query.isError?"Queue unavailable":job?`${job.state==="PAUSED"?"Paused":job.state==="COMPLETED"?"Finished":job.state==="CANCELLED"?"Cancelled":"Running"} · ${counts.DONE||0}/${total} generated`:"No active batch"}</span></>;
 if(query.isLoading)return <section className="as-run"><p className="kh-note" role="status">Loading…</p></section>;
 if(query.isError)return <section className="as-run"><p className="kh-error" role="alert">AI photos can't be reached right now. <button type="button" className="kh-link" onClick={()=>query.refetch()}>Try again</button></p></section>;
 // job is null until a first batch is made, and the built app reads its id while drawing, not only on a tap.
 const act=action=>{setAsking(null);control.mutate({locationId,batchId:job?.id,action});};
 const waiting=(counts.PENDING||0)+(counts.WAITING||0);
 // Dishes added after a run began are not part of it, so they need a run of their own.
 const inRun=new Set(items.map(i=>Number(i.menu_item_id)));
 const later=running?missing.filter(i=>!inRun.has(Number(i.id))).length:0;
 const paused=job?.state==="PAUSED";
 const tally=["DONE","PENDING","WAITING","FAILED","SKIPPED","CANCELLED"].filter(s=>counts[s]).map(s=>`${counts[s]} ${labels[s].toLowerCase()}`).join(", ");
 const cost=n=>money(data?.unitOutputUsd==null?null:Number(data.unitOutputUsd)*n);
 return <section className="as-run" aria-label="AI photos">
  {running?<>
   <h2>{paused?"AI photos are paused":"Making your photos"}</h2>
   <div className="as-bar" role="progressbar" aria-label="Photos finished" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{width:pct+"%"}}/></div>
   <p className="kh-note">{done} of {total} finished: {tally}.</p>
   {current?<p className="as-now"><SpinnerGapIcon className="animate-spin"/>{current.item_name}</p>:!paused&&wait>0?<p className="as-now">Next photo in {wait}s</p>:null}
   {paused&&job.reason&&!/^paused by/i.test(job.reason)&&<p className="pf-caution" role="status">{job.reason}</p>}
   {asking?<div className="kh-review"><p className="kh-note">{asking==="probe"?"This makes one photo and is charged. The rest stay paused.":`This stops the ${photos(waiting)} still waiting. One already being made may still finish.`}</p>
     <div className="iv-duo"><button type="button" className="kh-btn" onClick={()=>setAsking(null)}>Go back</button><button type="button" className="kh-btn kh-go" onClick={()=>act(asking)}>{asking==="probe"?"Make one photo":"Stop"}</button></div></div>
   :<div className="iv-duo">
     <button type="button" className={"kh-btn "+(paused?"kh-go iv-all":"")} disabled={busy} onClick={()=>act(paused?"resume":"pause")}>{paused?`Continue with ${photos(waiting)}`:"Pause"}</button>
     {paused&&<button type="button" className="kh-btn" disabled={busy||!!current||!waiting} onClick={()=>setAsking("probe")}>Try one first</button>}
     <button type="button" className="kh-btn kh-danger" disabled={busy} onClick={()=>setAsking("cancel")}>Stop</button>
   </div>}
   {later>0&&<p className="kh-note">{later} more {later===1?"dish was":"dishes were"} added after this began. Start again when it finishes to make {later===1?"its photo":"theirs"} too.</p>}
  </>:<>
   <h2>{data?.eligible?`${photos(data.eligible)} to make`:"No photos to make"}</h2>
   {job&&<p className="kh-note">Last time: {tally||"nothing was made"}.</p>}
   {data?.eligible>0&&<><button type="button" className="kh-btn kh-go" disabled={busy} onClick={()=>start.mutate(locationId)}><SparkleIcon weight="fill"/>{start.isPending?"Starting…":"Make them all with AI"}</button>
    <p className="kh-note">About {cost(data.eligible)} from your OpenAI account, plus small input charges and tax.</p></>}
  </>}
  <p className="kh-note">Closing this screen doesn't stop it. Photos you already have are never replaced.</p>
  {job&&<details className="kh-more"><summary>Each photo and its cost<CaretRightIcon weight="bold"/></summary>
   <div className="pf-chips" style={{marginTop:0}}>{["ALL",...Object.keys(labels).filter(s=>counts[s])].map(s=><button type="button" key={s} className="pf-chip" aria-pressed={filter===s} onClick={()=>setFilter(s)}>{s==="ALL"?"All":`${labels[s]} ${counts[s]}`}</button>)}</div>
   <ul className="as-jobs">{items.filter(i=>filter==="ALL"||i.state===filter).map(i=><li key={i.id}><span>{i.item_name}{i.message&&<small>{i.message}</small>}</span><span className={"as-tag "+(i.state==="DONE"?"as-good":i.state==="FAILED"?"as-bad":i.state==="RUNNING"?"as-warn":"")}>{labels[i.state]}</span></li>)}</ul>
   <p className="kh-note" style={{marginTop:10}}>Spent so far: about {money(job.spend?.output_estimate_usd)} on {photos(job.spend?.dispatched??0)}{job.spend?.uncertain>0?`, with ${job.spend.uncertain} not priced yet`:""}. {running&&`Still to come: about ${money(job.unitOutputUsd==null?null:Number(job.unitOutputUsd)*(waiting+(counts.RUNNING||0)))}. `}Made with {data?.model}, {data?.quality} quality.</p>
  </details>}
 </section>;
}
