import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getMenuImageBatch,startMenuImageBatch,controlMenuImageBatch } from "@/services/menu-service";
import { Sparkles,Pause,Play,Square,RefreshCw,Clock3,CheckCircle2,AlertCircle } from "lucide-react";
const terminal=["DONE","FAILED","SKIPPED","CANCELLED"];
const active=(job)=>job && (["RUNNING","PAUSED"].includes(job.state)||job.counts?.RUNNING>0);
const labels={PENDING:"Queued",RUNNING:"Generating",WAITING:"Waiting / rate limit",DONE:"Generated",FAILED:"Needs review",SKIPPED:"Skipped",CANCELLED:"Cancelled"};
const money=(v)=>v==null?"Unavailable":"$"+Number(v).toFixed(3);
export default function MenuImageBatchPanel({locationId,enabled=true,compact=false,onOpen}){
 const qc=useQueryClient();
 const [filter,setFilter]=useState("ALL");
 const [now,setNow]=useState(Date.now());
 useEffect(()=>setFilter("ALL"),[locationId]);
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
 if(query.isLoading)return <div className="bb-batch-panel">Loading generation queue…</div>;
 if(query.isError)return <div className="bb-batch-panel" role="alert">Queue unavailable. <button onClick={()=>query.refetch()}>Retry</button></div>;
 return <section className="bb-batch-panel" aria-label="AI image generation queue">
  <div className="bb-batch-title"><span className="bb-image-header-icon"><Sparkles size={19}/></span><div><h3>AI Image Studio</h3><p>One click · server-managed queue</p></div><button className="bb-batch-icon" aria-label="Refresh queue" onClick={()=>query.refetch()}><RefreshCw size={17}/></button></div>
  <div className="bb-batch-config"><span>{data?.model} · {data?.quality}</span><span>{data?.imageSize}</span><span>1 at a time · ≤3/min (app limit)</span></div>
  {!running && <div className="bb-batch-start"><div><strong>{data?.eligible||0} eligible missing images</strong><small>Estimated output cost {money(data?.unitOutputUsd==null?null:Number(data.unitOutputUsd)*(data.eligible||0))} · excludes input tokens, taxes, retries. Previously failed items may be included.</small></div><button className="bb-catalog-primary" disabled={busy||!data?.eligible} onClick={()=>start.mutate(locationId)}><Sparkles size={16}/>{start.isPending?"Starting…":"Generate all"}</button></div>}
  {data?.excludedRetail>0&&<p className="bb-batch-note">{data.excludedRetail} retail/shared catalog items excluded. Use actual package photos or the product image workflow.</p>}
  {job&&<>
   <div className="bb-batch-status"><strong>{job.state==="COMPLETED"?"Batch finished":job.state==="CANCELLED"?"Cancelled":job.state==="PAUSED"?"Paused":current?"Generating image":wait>0?"Pacing API requests":"Queued / waiting"}</strong><span>{done}/{total} processed · {pct}%</span></div>
   <div className="bb-batch-progress" role="progressbar" aria-label="Batch processed" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{width:pct+"%"}}/></div>
   <div className="bb-batch-metrics">{["DONE","PENDING","RUNNING","WAITING","FAILED","SKIPPED","CANCELLED"].map(s=><button type="button" key={s} className={"bb-batch-metric "+(filter===s?"selected":"")} aria-pressed={filter===s} onClick={()=>setFilter(filter===s?"ALL":s)}><strong>{counts[s]||0}</strong><small>{labels[s]}</small></button>)}</div>
   <p className="bb-batch-note">Tracked output estimate: <strong>{money(job.spend?.output_estimate_usd)}</strong> · {job.spend?.dispatched??0} API attempts · {job.spend?.uncertain??0} uncertain or unpriced. Includes returned images even if discarded. Historical attempts before tracking, input charges and taxes are not included.</p>
   <p className="bb-batch-note">Remaining projected output: {money(job.unitOutputUsd==null?null:Number(job.unitOutputUsd)*((counts.PENDING||0)+(counts.WAITING||0)+(counts.RUNNING||0)))} · reported tokens: {job.spend?.input_tokens??"—"} input / {job.spend?.output_tokens??"—"} output.</p>
   {current&&<p className="bb-batch-current"><Clock3 size={15}/> {current.item_name} · attempt {current.attempts}</p>}
   {running&&!current&&wait>0&&<p className="bb-batch-current"><Clock3 size={15}/> Next dispatch in {wait}s (subject to provider limits)</p>}
   {job.reason&&<p className="bb-batch-note" role="status">{job.reason}</p>}
   {["RUNNING","PAUSED"].includes(job.state)&&<div className="bb-batch-actions">{job.state==="PAUSED"&&<button className="bb-catalog-secondary" disabled={busy||!!current||!(counts.PENDING||counts.WAITING)} onClick={()=>{if(window.confirm("Generate one test image? This uses one paid API request and leaves the remaining batch paused."))control.mutate({locationId,batchId:job.id,action:"probe"})}}><Sparkles size={15}/> Test one image</button>}<button className="bb-catalog-secondary" disabled={busy} onClick={()=>control.mutate({locationId,batchId:job.id,action:job.state==="PAUSED"?"resume":"pause"})}>{job.state==="PAUSED"?<Play size={15}/>:<Pause size={15}/>} {job.state==="PAUSED"?"Resume":"Pause"}</button><button className="bb-catalog-secondary" disabled={busy} onClick={()=>{if(window.confirm("Cancel pending images? An in-flight request may still finish."))control.mutate({locationId,batchId:job.id,action:"cancel"})}}><Square size={15}/> Cancel pending</button></div>}
   <details className="bb-batch-details"><summary>Item progress · {filter==="ALL"?"All items":labels[filter]}</summary><div className="bb-batch-rows">{items.filter(i=>filter==="ALL"||i.state===filter).map(i=><div key={i.id} className="bb-batch-row"><span>{i.state==="DONE"?<CheckCircle2 size={17}/>:i.state==="FAILED"?<AlertCircle size={17}/>:<Clock3 size={17}/>}</span><div><strong>{i.item_name}</strong>{i.message&&<small>{i.message}</small>}{i.spend&&<small>Output estimate {money(i.spend.output_estimate_usd)} · {i.spend.dispatched} dispatched</small>}</div><span>{labels[i.state]}</span></div>)}</div></details>
  </>}
  <p className="bb-batch-note">Closing this screen does not stop the job. Existing images are preserved. Temporary rate limits retry with backoff; billing or access errors pause the queue.</p>
 </section>
}
