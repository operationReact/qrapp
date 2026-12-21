import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {getPreOrderMealPeriods,updatePreOrderMealPeriods} from "@/services/order-service";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";

const INTERVALS=[15,20,30,45,60,90,120];


/** Admin editor for a food court's pre-order meal periods (Breakfast, Lunch, …). Slots are built from these. */
export default function PreOrderMealPeriods({locationId,enabled=true}){
 const qc=useQueryClient();
 const q=useQuery({queryKey:["pre-orders","meal-periods",locationId],queryFn:()=>getPreOrderMealPeriods(locationId),enabled:enabled&&!!locationId});
 const [draft,setDraft]=useState(null);
 const rows=draft??q.data??[];
 const save=useMutation({mutationFn:()=>updatePreOrderMealPeriods(locationId,rows),onSuccess:saved=>{setDraft(null);qc.setQueryData(["pre-orders","meal-periods",locationId],saved);qc.invalidateQueries({queryKey:["pre-orders"]});qc.invalidateQueries({queryKey:["ordering-availability",locationId]});toast.success("Meal periods saved")},onError:e=>toast.error(e?.response?.data?.message||"Couldn't save meal periods")});
 const set=(i,key,value)=>setDraft(rows.map((r,j)=>j===i?{...r,[key]:value}:r));
 if(q.isLoading)return <p className="text-sm">Loading meal periods…</p>;
 if(q.isError)return <Button variant="outline" onClick={()=>q.refetch()}>Retry meal periods</Button>;
 return <form className="bb-ap-settings-form" onSubmit={e=>{e.preventDefault();save.mutate()}}>
  <p className="bb-ap-subtle">Set the first and last pickup times for each meal (IST).</p>
  {rows.map((r,i)=><fieldset key={r.id||i} className="bb-ap-settings-group">
   <legend>{r.name}</legend>
   <div className="bb-ap-period-fields">
    <label>First slot<input type="time" required value={r.start} onChange={e=>set(i,"start",e.target.value)}/></label>
    <label>Last slot<input type="time" required value={r.end} onChange={e=>set(i,"end",e.target.value)}/></label>
    <label>Interval<select value={r.intervalMinutes} onChange={e=>set(i,"intervalMinutes",Number(e.target.value))}>{INTERVALS.map(m=><option key={m} value={m}>{m} min</option>)}</select></label>
   </div>
  </fieldset>)}
  <p className="bb-ap-subtle">Changing pickup times does not change assigned meal tags.</p>
  <div className="bb-ap-settings-save">{draft&&<button type="button" onClick={()=>setDraft(null)} disabled={save.isPending}>Discard</button>}<button className="bb-ap-primary" type="submit" disabled={!draft||save.isPending}>{save.isPending?"Saving…":"Save pickup windows"}</button></div>
 </form>;
}
