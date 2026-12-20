import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Dialog,DialogContent,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {getOrderingAvailability,updateOrderingAvailability} from "@/services/menu-service";
import {ORDERING_MODES,modeLabel} from "@/lib/orderingAvailability";
import {toast} from "sonner";

export default function ManagePreOrderMenu({locationId,open,onOpenChange}){
 const qc=useQueryClient(),[search,setSearch]=useState(""),[filter,setFilter]=useState("ALL"),[selected,setSelected]=useState([]),[mode,setMode]=useState("BOTH");
 const q=useQuery({queryKey:["ordering-availability",locationId],queryFn:()=>getOrderingAvailability(locationId),enabled:open&&!!locationId});
 const items=Array.isArray(q.data)?q.data:[];
 const visible=items.filter(i=>(filter==="ALL"||i.orderingAvailability===filter)&&`${i.name} ${i.category}`.toLowerCase().includes(search.trim().toLowerCase()));
 const update=useMutation({mutationFn:({ids,value})=>updateOrderingAvailability(locationId,ids,value),onSuccess:()=>{setSelected([]);qc.invalidateQueries();toast.success("Ordering availability updated")},onError:e=>toast.error(e?.response?.data?.message||"Couldn't update ordering availability")});
 const toggle=id=>setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):prev.length<200?[...prev,id]:prev);
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden"><DialogHeader><DialogTitle>Manage pre-order menu</DialogTitle></DialogHeader>
 <p className="text-sm text-muted-foreground">Select dishes and configure where customers can order them. Changes apply only to the selected food court.</p>
 <div className="grid grid-cols-3 gap-2 text-center text-xs">{ORDERING_MODES.map(m=><button type="button" key={m.value} onClick={()=>setFilter(filter===m.value?"ALL":m.value)} className={"rounded-lg border p-2 "+(filter===m.value?"border-primary bg-primary/5":"")}><strong className="block text-xl">{items.filter(i=>i.orderingAvailability===m.value).length}</strong>{m.label}</button>)}</div>
 <Input placeholder="Search dish or category" value={search} onChange={e=>setSearch(e.target.value)}/>
 <div className="flex items-center justify-between gap-2 text-sm"><label className="flex gap-2 items-center"><input type="checkbox" checked={visible.length>0&&visible.every(i=>selected.includes(i.id))} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,...visible.map(i=>i.id)])].slice(0,200):prev.filter(id=>!visible.some(i=>i.id===id)))}/>Select visible</label><span>{selected.length} selected</span></div>
 <div className="min-h-0 overflow-y-auto divide-y border rounded-lg">{q.isLoading?<p className="p-4">Loading dishes…</p>:q.isError?<Button onClick={()=>q.refetch()}>Retry</Button>:!visible.length?<p className="p-4 text-muted-foreground">No dishes found.</p>:visible.map(i=><label key={i.id} className="flex items-center gap-3 p-3 cursor-pointer"><input type="checkbox" checked={selected.includes(i.id)} onChange={()=>toggle(i.id)} /><span className="flex-1 min-w-0"><strong className="block text-sm truncate">{i.name}</strong><small className="text-muted-foreground">{i.category}{!i.available||i.hidden?" · Currently unavailable":""}</small></span><span className="text-xs font-medium text-right">{modeLabel(i.orderingAvailability)}</span></label>)}</div>
 <div className="flex flex-wrap items-center gap-2 pt-2"><select aria-label="Set selected ordering availability" className="border rounded-md p-2 text-sm bg-background flex-1" value={mode} onChange={e=>setMode(e.target.value)}>{ORDERING_MODES.map(m=><option value={m.value} key={m.value}>{m.label}</option>)}</select><Button disabled={!selected.length||update.isPending} onClick={()=>update.mutate({ids:selected,value:mode})}>{update.isPending?"Saving…":`Apply to ${selected.length} dishes`}</Button></div>
 </DialogContent></Dialog>
}
