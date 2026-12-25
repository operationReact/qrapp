import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { LoaderCircle } from "lucide-react";
import { ArrowUUpLeftIcon, CaretDownIcon, CopyIcon, FileTextIcon, PhoneIcon, XCircleIcon, XIcon } from "@phosphor-icons/react";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { completeManualRefund, downloadAdminInvoice, getAdminOrder, getOrderSupportRequests, resolveOrderSupportRequest } from "@/services/order-service";
import { isOrderPaid } from "@/lib/utils";
import { parseApiError } from "@/lib/api-error-parser";
import { orderCall } from "@/lib/liveOrder";
import { amountOf, billOf, isLate, stageOf, timeWords } from "@/lib/kitchenQueue";
import { useMoveOrder } from "@/hooks/useKitchenActions";
import KitchenItems from "./KitchenItems";
import KitchenAction from "./KitchenAction";
import { phoneOf } from "./KitchenCard";
import "@/styles/kitchen-queue.css";

const STATUS_META = {
  PRE_ORDERED: { label: "Pre-order", color: "#1c1917" },
  ORDER_PLACED: { label: "New", color: "#1c1917" },
  PREPARING: { label: "Cooking", color: "#1c1917" },
  READY: { label: "Ready", color: "#067a45" },
  COMPLETED: { label: "Handed over", color: "#067a45" },
  CANCELLED: { label: "Cancelled", color: "#c0182a" },
};
const when = (value) => (value ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const money = (value) => `${value < 0 ? "−" : ""}₹${Math.abs(value).toFixed(2)}`;

const BACKWARD_ACTIONS = {
  PREPARING: { target: "ORDER_PLACED", label: "Move back to New", requiresReason: true },
  READY: { target: "PREPARING", label: "Move back to Cooking", requiresReason: true },
  COMPLETED: { target: "READY", label: "Move back to Ready", requiresReason: true },
};

const BACKWARD_REASONS = [
  { value: "incorrect_advancement", label: "Incorrectly advanced" },
  { value: "payment_pending", label: "Payment not completed" },
  { value: "preparation_issue", label: "Item preparation issue" },
  { value: "customer_request", label: "Customer requested change" },
  { value: "operational_correction", label: "Operational correction" },
  { value: "other", label: "Other" },
];

const CANCEL_REASONS = [
  { value: "customer_requested", label: "Customer requested cancellation" },
  { value: "item_unavailable", label: "Item unavailable" },
  { value: "kitchen_issue", label: "Kitchen issue" },
  { value: "payment_issue", label: "Payment issue" },
  { value: "duplicate_order", label: "Duplicate order" },
  { value: "other", label: "Other" },
];

function CancelOrderDialog({ isOpen, onOpenChange, order, onConfirm, isLoading }) {
  const [selectedReason, setSelectedReason] = useState("");
  const [otherReason, setOtherReason] = useState("");

  const handleConfirm = () => {
    if (!selectedReason) {
      toast.error("Please select a reason for cancelling.");
      return;
    }
    if (selectedReason === "other" && !otherReason.trim()) {
      toast.error("Please describe the reason.");
      return;
    }
    onConfirm(selectedReason === "other" ? otherReason.trim() : selectedReason);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-left">Cancel order {order && orderCall(order)}?</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-gray-700">
            Stock will be restored. Wallet and online payments are refunded automatically.
            Pay-at-stall orders need a manual refund.
          </p>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-900">Reason (required)</label>
            <Select value={selectedReason} onValueChange={setSelectedReason}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {CANCEL_REASONS.map((reason) => (
                  <SelectItem key={reason.value} value={reason.value}>
                    {reason.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedReason === "other" && (
              <input
                type="text"
                value={otherReason}
                onChange={(event) => setOtherReason(event.target.value)}
                maxLength={200}
                placeholder="Describe the reason"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            )}
          </div>
        </div>
        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Keep Order
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {isLoading && <LoaderCircle className="h-4 w-4 animate-spin" />}
            Cancel Order
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StageControlDialog({
  isOpen,
  onOpenChange,
  order,
  targetStatus,
  isBackward,
  onConfirm,
  isLoading,
}) {
  const [selectedReason, setSelectedReason] = useState("");
  const [otherReason, setOtherReason] = useState("");

  const handleConfirm = () => {
    if (isBackward && !selectedReason) {
      toast.error("Please select a reason for moving back.");
      return;
    }
    if (selectedReason === "other" && !otherReason.trim()) {
      toast.error("Please provide a reason.");
      return;
    }
    const reason = selectedReason === "other" ? otherReason : selectedReason;
    onConfirm(reason);
  };

  const currentMeta = STATUS_META[order?.status];
  const targetMeta = STATUS_META[targetStatus];

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[20px]">
        <DialogHeader>
          <DialogTitle className="text-left">
            {isBackward ? "Move Order Back?" : "Advance Order?"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-700">Current Stage</p>
            <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
              <div
                className="size-2 rounded-full"
                style={{ backgroundColor: currentMeta?.color }}
                aria-hidden="true"
              />
              <span className="font-semibold text-sm text-gray-900">
                {currentMeta?.label}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-700">New Stage</p>
            <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
              <div
                className="size-2 rounded-full"
                style={{ backgroundColor: targetMeta?.color }}
                aria-hidden="true"
              />
              <span className="font-semibold text-sm text-gray-900">
                {targetMeta?.label}
              </span>
            </div>
          </div>

          {isBackward && (
            <div className="space-y-2">
              <label htmlFor="reason" className="text-sm font-medium text-gray-700">
                Reason (Required)
              </label>
              <Select value={selectedReason} onValueChange={setSelectedReason}>
                <SelectTrigger id="reason" className="rounded-lg">
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  {BACKWARD_REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {selectedReason === "other" && (
                <input
                  type="text"
                  placeholder="Please explain..."
                  value={otherReason}
                  onChange={(e) => setOtherReason(e.target.value)}
                  maxLength={100}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
            className="flex-1 px-4 py-2 text-sm font-semibold text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gray-900 rounded-lg hover:bg-gray-800 disabled:opacity-50"
          >
            {isLoading && <LoaderCircle size={16} className="animate-spin" />}
            {isBackward ? "Move Back" : "Advance"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelledNote({ order, locationId }) {
  const queryClient = useQueryClient();
  const [reference, setReference] = useState("");
  const refund = useMutation({
    mutationFn: () => completeManualRefund(order.id, reference.trim(), locationId),
    onSuccess: () => { toast.success("Refund marked complete"); setReference(""); queryClient.invalidateQueries({ queryKey: ["orders", "admin"] }); },
    onError: (error) => toast.error(parseApiError(error).message || "Could not complete refund"),
  });
  const amount = `₹${Number(order.refundAmount || order.customerPaid || 0).toFixed(2)}`;
  return <div className="kd-cancelled">
    <p><b>Cancelled{order.cancelReason ? `: ${order.cancelReason.replaceAll("_", " ")}` : ""}</b></p>
    {order.cancelledBy && <p>By {order.cancelledBy}{order.cancelledAt ? `, ${when(order.cancelledAt)}` : ""}</p>}
    {order.refundStatus === "REFUNDED" && <p>Refunded {amount}{order.refundReference ? ` (ref ${order.refundReference})` : ""}</p>}
    {order.refundStatus === "PENDING" && <p>The refund of {amount} is on its way. Open the order again to see the latest status.</p>}
    {order.refundStatus === "MANUAL_REQUIRED" && <>
      <p>The automatic refund needs attention. Return {amount} to the customer{["PHONEPE", "RAZORPAY"].includes(order.paymentMethod) ? `, or check it on the ${order.paymentMethod === "PHONEPE" ? "PhonePe" : "Razorpay"} dashboard` : ""}, then enter the reference.</p>
      <form onSubmit={(event) => { event.preventDefault(); if (reference.trim()) refund.mutate(); }}>
        <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Refund reference" aria-label="Refund reference" maxLength={120} />
        <button type="submit" className="kq-quiet" disabled={!reference.trim() || refund.isPending}>{refund.isPending ? "Saving…" : "Mark refunded"}</button>
      </form>
    </>}
  </div>;
}

function Support({ orderId, locationId }) {
  const queryClient = useQueryClient(), queryKey = ["orders", "admin", orderId, "support-requests", { locationId }];
  const { data = [] } = useQuery({ queryKey, queryFn: () => getOrderSupportRequests(orderId, locationId), retry: false });
  const resolve = useMutation({
    mutationFn: (id) => resolveOrderSupportRequest(orderId, id, locationId),
    onSuccess: () => { toast.success("Marked resolved"); queryClient.invalidateQueries({ queryKey }); },
    onError: (error) => toast.error(parseApiError(error).message || "Could not resolve request"),
  });
  if (!Array.isArray(data) || !data.length) return null;
  return <section className="kd-support"><h3>Customer asked for help</h3>
    {data.map((request) => <div key={request.id}>
      <p>{request.message}</p>
      <footer><span>{request.status === "OPEN" ? "Open" : "Resolved"}{request.createdAt ? `, ${when(request.createdAt)}` : ""}</span>
        {request.status === "OPEN" && <button type="button" className="kq-quiet" onClick={() => resolve.mutate(request.id)} disabled={resolve.isPending}>Mark resolved</button>}</footer>
    </div>)}
  </section>;
}

export function KitchenQueueOrderDetailPanel({ orderId, isOpen, onOpenChange, locationId }) {
  const [asking, setAsking] = useState(null); // "back" or "cancel"
  const [saving, setSaving] = useState(false);
  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ["orders", "admin", orderId, { locationId }],
    queryFn: () => getAdminOrder(orderId, locationId),
    enabled: isOpen && Boolean(orderId),
    refetchInterval: 15000,
  });
  const move = useMoveOrder(locationId, () => { setAsking(null); toast.success("Order updated"); });
  if (!isOpen) return null;

  const copy = () => navigator.clipboard.writeText(order.orderNumber).then(() => toast.success("Order number copied"), () => toast.error("Couldn’t copy the order number"));
  const invoice = async () => {
    setSaving(true);
    try {
      const url = URL.createObjectURL(await downloadAdminInvoice(orderId));
      const link = document.createElement("a");
      link.href = url; link.download = `BroAndBro-Invoice-${order.orderNumber || orderId}.pdf`;
      document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch { toast.error("Unable to download the invoice."); } finally { setSaving(false); }
  };
  const meta = order && (STATUS_META[order.status] || { label: order.status, color: "#6b625a" });
  const live = order && stageOf(order), paid = order && isOrderPaid(order), phone = order && phoneOf(order.phone);
  const back = order && BACKWARD_ACTIONS[order.status], canCancel = order?.availableTransitions?.includes("CANCELLED");
  const paidWord = order?.refundStatus === "REFUNDED" ? "Refunded" : paid ? "Paid" : "Not paid";

  return <>
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="kq-root kd" showCloseButton={false}>
        <header className="kd-head">
          <DialogTitle className="kd-title">{order ? orderCall(order) : "Order"}</DialogTitle>
          {order && <p style={{ "--tone": isLate(order) ? "var(--kq-delayed)" : meta.color }}><b>{meta.label}</b>{live && <span>{timeWords(order)}</span>}</p>}
          <DialogClose className="kd-close" aria-label="Close"><XIcon size={20} weight="bold" /></DialogClose>
        </header>
        {isLoading ? <div className="kd-wait"><LoaderCircle size={26} className="animate-spin" /></div>
          : error || !order ? <div className="kd-wait"><p>Couldn’t load this order.</p><button type="button" className="kq-quiet" onClick={() => refetch()}>Try again</button></div>
            : <>
              <div className="kd-body">
                {order.status === "CANCELLED" && <CancelledNote order={order} locationId={locationId} />}
                <KitchenItems order={order} locationId={locationId} prices />
                {order.adminNote && <p className="kd-note">{order.adminNote}</p>}
                <details className="kd-bill">
                  <summary><span>Bill <em data-paid={paid || undefined}>{paidWord}</em></span><b>₹{amountOf(order)}</b><CaretDownIcon size={16} weight="bold" aria-hidden="true" /></summary>
                  <dl>{billOf(order).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
                    <div><dt>{paid ? "Customer paid" : "To collect"}</dt><dd>{money(Number(order.customerPaid) || order.total || 0)}</dd></div></dl>
                </details>
                <section className="kd-facts">
                  <p><span>{order.userName || "Guest"}</span>{phone && <a href={phone.href}><PhoneIcon size={16} weight="fill" aria-hidden="true" />{phone.label}</a>}</p>
                  <p><span>Ordered {when(order.createdAt)}</span></p>
                  {order.scheduledAt && <p><span>Pickup {when(order.scheduledAt)}</span></p>}
                  <button type="button" onClick={copy}><span>{order.orderNumber}</span><CopyIcon size={17} aria-hidden="true" /></button>
                </section>
                <Support orderId={orderId} locationId={locationId} />
                {order.history?.length > 0 && <details className="kd-history">
                  <summary><span>What happened</span><CaretDownIcon size={16} weight="bold" aria-hidden="true" /></summary>
                  <ol>{order.history.map((entry, index) => <li key={index} style={{ "--tone": STATUS_META[entry.newStatus]?.color }}>
                    <b>{STATUS_META[entry.newStatus]?.label || entry.newStatus}</b><time>{when(entry.changedAt)}</time>
                    {(entry.reason || entry.note || entry.changedBy) && <span>{[entry.reason?.replaceAll("_", " "), entry.note, entry.changedBy && `by ${entry.changedBy}`].filter(Boolean).join(", ")}</span>}
                  </li>)}</ol>
                </details>}
                <div className="kd-more">
                  <button type="button" onClick={invoice} disabled={saving}><FileTextIcon size={19} aria-hidden="true" />{saving ? "Downloading…" : "Download invoice"}</button>
                  {back && <button type="button" onClick={() => setAsking("back")}><ArrowUUpLeftIcon size={19} aria-hidden="true" />{back.label}</button>}
                  {canCancel && <button type="button" data-danger onClick={() => setAsking("cancel")}><XCircleIcon size={19} aria-hidden="true" />Cancel order</button>}
                </div>
              </div>
              {live && <footer className="kd-foot"><KitchenAction order={order} locationId={locationId} /></footer>}
            </>}
      </DialogContent>
    </Dialog>
    {order && asking === "back" && <StageControlDialog isOpen onOpenChange={(open) => { if (!open) setAsking(null); }} order={order} targetStatus={back?.target} isBackward
      onConfirm={(reason) => move.mutate({ orderId, status: back.target, reason })} isLoading={move.isPending} />}
    {order && asking === "cancel" && <CancelOrderDialog isOpen onOpenChange={(open) => { if (!open) setAsking(null); }} order={order}
      onConfirm={(reason) => move.mutate({ orderId, status: "CANCELLED", reason })} isLoading={move.isPending} />}
  </>;
}
