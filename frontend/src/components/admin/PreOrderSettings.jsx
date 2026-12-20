import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {getPreOrderRules,updatePreOrderRules} from "@/services/order-service";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogFooter} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import PreOrderMealPeriods from "@/components/admin/PreOrderMealPeriods";
export default function PreOrderSettings({locationId,open,onOpenChange}){
 const qc=useQueryClient();
 const {data,isLoading,isError,refetch}=useQuery({queryKey:["pre-orders","rules",locationId],queryFn:()=>getPreOrderRules(locationId),enabled:open&&!!locationId});
 const [draft,setDraft]=useState(null);
 const rules=draft??data;
 const mutation=useMutation({mutationFn:()=>updatePreOrderRules(locationId,rules),onSuccess:()=>{qc.invalidateQueries({queryKey:["pre-orders"]});toast.success("Booking rules saved");onOpenChange(false)},onError:e=>toast.error(e?.response?.data?.message||"Unable to save settings")});
 const set=(name,value)=>setDraft({...rules,[name]:value});
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Pre-order booking rules</DialogTitle></DialogHeader>{isLoading?<p>Loading settings…</p>:isError?<Button onClick={()=>refetch()}>Retry settings</Button>:rules&&<form className="grid gap-3" onSubmit={e=>{e.preventDefault();mutation.mutate()}}>
 <label className="flex gap-2 items-center"><input type="checkbox" checked={rules.enabled} onChange={e=>set("enabled",e.target.checked)}/> Accept new pre-orders</label>
 <label>Minimum advance notice (days)<input className="w-full rounded-lg border p-2" type="number" min="1" max="30" required value={rules.leadDays} onChange={e=>set("leadDays",Number(e.target.value))}/></label>
 <label>Maximum orders per pickup slot<input className="w-full rounded-lg border p-2" type="number" min="1" max="300" required value={rules.capacity} onChange={e=>set("capacity",Number(e.target.value))}/></label>
 <label>Daily cutoff (IST)<input className="w-full rounded-lg border p-2" type="time" required value={rules.cutoff} onChange={e=>set("cutoff",e.target.value)}/></label>
 <label className="flex gap-2 items-center"><input type="checkbox" checked={rules.weekends} onChange={e=>set("weekends",e.target.checked)}/> Allow weekend pickups</label>
 <p className="text-xs text-muted-foreground">Changes apply only to new bookings and reschedules, not existing orders.</p>
 <DialogFooter><Button type="button" variant="outline" onClick={()=>onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={mutation.isPending}>Save rules</Button></DialogFooter></form>}<hr className="my-2"/><PreOrderMealPeriods locationId={locationId} enabled={open}/></DialogContent></Dialog>
}
