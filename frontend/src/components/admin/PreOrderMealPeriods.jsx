import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {getPreOrderMealPeriods,updatePreOrderMealPeriods} from "@/services/order-service";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";

const INTERVALS=[15,20,30,45,60,90,120];
const blank=()=>({id:"",name:"",start:"",end:"",intervalMinutes:30});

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
 return <form className="grid gap-3" onSubmit={e=>{e.preventDefault();save.mutate()}}>
  <div><h3 className="font-semibold">Meal periods</h3><p className="text-xs text-muted-foreground">Customers pick a pickup time inside these periods. Each dish can be limited to some periods in Manage pre-order menu.</p></div>
  {rows.map((r,i)=><fieldset key={r.id||"new-"+i} className="grid grid-cols-[1fr_auto_auto_auto_auto] items-end gap-2 rounded-lg border p-2">
   <legend className="sr-only">{r.name||"New period"}</legend>
   <label className="text-xs">Name<input className="w-full rounded-md border p-2 text-sm" required maxLength={40} value={r.name} onChange={e=>set(i,"name",e.target.value)}/></label>
   <label className="text-xs">From<input className="rounded-md border p-2 text-sm" type="time" required value={r.start} onChange={e=>set(i,"start",e.target.value)}/></label>
   <label className="text-xs">Last slot<input className="rounded-md border p-2 text-sm" type="time" required value={r.end} onChange={e=>set(i,"end",e.target.value)}/></label>
   <label className="text-xs">Every<select className="rounded-md border p-2 text-sm bg-background" value={r.intervalMinutes} onChange={e=>set(i,"intervalMinutes",Number(e.target.value))}>{INTERVALS.map(m=><option key={m} value={m}>{m} min</option>)}</select></label>
   <Button type="button" variant="ghost" size="sm" aria-label={"Remove "+(r.name||"period")} disabled={rows.length<=1} onClick={()=>setDraft(rows.filter((_,j)=>j!==i))}>Remove</Button>
  </fieldset>)}
  <p className="text-xs text-muted-foreground">Renaming a period keeps its dishes. Removing one makes its dishes available in every remaining period unless they are limited to others.</p>
  <div className="flex flex-wrap gap-2 justify-between">
   <Button type="button" variant="outline" disabled={rows.length>=8} onClick={()=>setDraft([...rows,blank()])}>+ Add period</Button>
   <div className="flex gap-2">{draft&&<Button type="button" variant="ghost" onClick={()=>setDraft(null)}>Discard</Button>}<Button type="submit" disabled={!draft||save.isPending}>{save.isPending?"Saving…":"Save meal periods"}</Button></div>
  </div>
 </form>;
}
