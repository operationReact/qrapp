import { CircleNotchIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMarkOrderAsPaid } from "@/hooks/useOrderMutations";
import { orderCall } from "@/lib/liveOrder";
import { amountOf } from "@/lib/kitchenQueue";

/** Asked once, because an order wrongly marked paid is money lost. */
export default function PaymentConfirm({ order, locationId, open, onOpenChange }) {
  const paid = useMarkOrderAsPaid(locationId, () => onOpenChange(false));
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="kq-ask" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>Did you receive ₹{amountOf(order)}?</DialogTitle>
        <DialogDescription>Order {orderCall(order)}{order.userName ? ` for ${order.userName}` : ""}. Check the cash or UPI before you say yes.</DialogDescription>
      </DialogHeader>
      <div className="kq-ask-actions">
        <button type="button" className="kq-quiet" onClick={() => onOpenChange(false)} disabled={paid.isPending}>Not yet</button>
        <button type="button" className="kq-go" data-stage="READY" onClick={() => paid.mutate(order.id)} disabled={paid.isPending} aria-busy={paid.isPending}>
          {paid.isPending && <CircleNotchIcon className="animate-spin" size={19} />}Yes, received
        </button>
      </div>
    </DialogContent>
  </Dialog>;
}
