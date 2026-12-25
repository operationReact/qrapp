import {useMemo,useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {getKitchenPreOrders,updateOrderStatusAdmin} from "@/services/order-service";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {indiaDate,pickupLabel} from "@/components/PreOrderSchedulePicker";
import {toast} from "sonner";
import KitchenItems from "./KitchenItems";
import KitchenAction from "./KitchenAction";
import {orderCall} from "@/lib/liveOrder";

const lanes=[["ORDER_PLACED","Scheduled","PREPARING","Start preparation"],["PREPARING","Preparing","READY","Mark ready"],["READY","Ready for pickup","COMPLETED","Confirm handover"],["COMPLETED","Completed",null,null]];
export default function ScheduledPreOrders({locationId}){
 const [date,setDate]=useState(indiaDate());
 const qc=useQueryClient();
 const {data:orders=[],isLoading,isError,refetch}=useQuery({queryKey:["pre-orders","kitchen",locationId,date],queryFn:()=>getKitchenPreOrders(locationId,date),enabled:!!locationId&&!!date,refetchInterval:10000,refetchIntervalInBackground:true});
 const mutation=useMutation({mutationFn:({id,status})=>updateOrderStatusAdmin(id,{status},locationId),onSuccess:()=>{qc.invalidateQueries({queryKey:["pre-orders"]});qc.invalidateQueries({queryKey:["orders"]});toast.success("Pre-order updated")},onError:e=>toast.error(e?.response?.data?.message||"Could not update pre-order")});
 const demand=useMemo(()=>{const counts=new Map();for(const o of orders)if(o.status!=="COMPLETED")for(const i of o.items||[]){const key=i.itemId??i.name;const old=counts.get(key);counts.set(key,{name:i.name,quantity:(old?.quantity||0)+i.quantity})}return [...counts.values()]},[orders]);
 return <section className="space-y-3"><div className="rounded-xl border bg-white p-3"><div className="flex items-center justify-between flex-wrap gap-2"><div><h2 className="font-bold text-lg">Scheduled pre-orders</h2><p className="text-sm text-muted-foreground">Confirmed orders by pickup date, India time</p></div><div className="flex gap-2 flex-wrap"><Button size="sm" variant={date===indiaDate()?"default":"outline"} onClick={()=>setDate(indiaDate())}>Today</Button><Button size="sm" variant={date===indiaDate(1)?"default":"outline"} onClick={()=>setDate(indiaDate(1))}>Tomorrow</Button><input type="date" className="rounded-lg border px-2 text-sm" value={date} onChange={e=>setDate(e.target.value)} aria-label="Kitchen pickup date"/></div></div></div>
 {!locationId?<p>Select your food court.</p>:isLoading?<p>Loading scheduled orders…</p>:isError?<div role="alert">Could not load scheduled orders. <Button variant="outline" onClick={()=>refetch()}>Retry</Button></div>:<>
 <div className="rounded-xl border bg-white p-3"><h3 className="font-bold mb-2">Preparation summary</h3><div className="flex flex-wrap gap-2">{demand.length?demand.map(i=><Badge key={i.name} variant="outline">{i.quantity} × {i.name}</Badge>):<p className="text-sm text-muted-foreground">No outstanding preparation for this date.</p>}</div></div>
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{lanes.map(([status,label,next,action])=>{const group=orders.filter(o=>o.status===status);return <section key={status} className="rounded-xl bg-stone-100 border p-3 space-y-3"><h3 className="font-bold flex justify-between">{label}<Badge variant="secondary">{group.length}</Badge></h3>{!group.length&&<p className="text-sm text-muted-foreground">No orders</p>}{group.map(o=><article key={o.id} className="rounded-xl border bg-white p-3 space-y-3 shadow-sm"><div className="flex items-start justify-between gap-2"><strong className="text-2xl leading-none tabular-nums" title={o.orderNumber}>{orderCall(o)}</strong><Badge variant="outline">{label}</Badge></div><p className="font-bold text-base text-primary">{pickupLabel(o.scheduledAt)}</p><p className="text-sm">{o.userName||o.phone||"Customer"}</p><div className="border-t pt-1"><KitchenItems order={o} locationId={locationId}/></div>{o.adminNote&&<p className="text-sm bg-amber-50 text-amber-800 p-2 rounded-lg">{o.adminNote}</p>}<p className="text-xs text-muted-foreground">{o.paymentStatus==="PAID"?"Payment confirmed":"Payment at pickup"}</p>{status==="READY"?<KitchenAction order={o} locationId={locationId}/>:next&&<Button className="min-h-11 w-full" disabled={mutation.isPending||(status==="ORDER_PLACED"&&date>indiaDate())} onClick={()=>mutation.mutate({id:o.id,status:next})}>{action}</Button>}</article>)}</section>})}</div></>}
 </section>
}
