import { useMutation,useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import PreOrderSchedulePicker,{usePreOrderSchedule} from "@/components/PreOrderSchedulePicker";
import {rescheduleMyPreOrder,rescheduleAdminPreOrder} from "@/services/order-service";
export default function PreOrderRescheduleDialog({order,admin=false,open,onOpenChange}){
 const qc=useQueryClient();
 const schedule=usePreOrderSchedule(open?order.locationId:null,order.scheduledAt);
 const mutation=useMutation({mutationFn:()=>admin?rescheduleAdminPreOrder(order.id,order.locationId,schedule.scheduledAt):rescheduleMyPreOrder(order.id,schedule.scheduledAt),onSuccess:()=>{qc.invalidateQueries({queryKey:["pre-orders"]});qc.invalidateQueries({queryKey:["orders"]});toast.success("Pickup updated. Awaiting staff confirmation.");onOpenChange(false)},onError:e=>toast.error(e?.response?.data?.message||"Unable to reschedule")});
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Reschedule pickup · {order.orderNumber}</DialogTitle></DialogHeader><PreOrderSchedulePicker model={schedule}/><p className="text-sm text-muted-foreground">The order will return to pending confirmation. Your payment will not be charged again.</p><DialogFooter><Button variant="outline" onClick={()=>onOpenChange(false)}>Cancel</Button><Button disabled={!schedule.valid||mutation.isPending} onClick={()=>mutation.mutate()}>Save new pickup</Button></DialogFooter></DialogContent></Dialog>;
}
