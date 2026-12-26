import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { NotePencilIcon, PhoneIcon, XCircleIcon } from "@phosphor-icons/react";
import { acceptPreOrder, updatePreOrder } from "@/services/order-service";
import PreOrderRescheduleDialog from "@/components/PreOrderRescheduleDialog";
import { indiaDate } from "@/components/PreOrderSchedulePicker";
import { isOrderPaid } from "@/lib/utils";
import { orderCall } from "@/lib/liveOrder";
import { amountOf, dayOf, pickupTime } from "@/lib/kitchenQueue";
import KitchenItems from "./kitchen-queue/KitchenItems";
import "@/styles/kitchen-queue.css";

const STATUS_CFG = {
  PRE_ORDERED: { label: "To accept", tone: "BOOKED" },
  ORDER_PLACED: { label: "Accepted", tone: "ACCEPTED" },
  PREPARING: { label: "Cooking", tone: "COOKING" },
  READY: { label: "Ready", tone: "READY" },
  COMPLETED: { label: "Done", tone: "DONE" },
  CANCELLED: { label: "Cancelled", tone: "OFF" },
};
const NEXT_ACTION = {
  PRE_ORDERED: { label: "Accept" },
  ORDER_PLACED: { status: "PREPARING", label: "Start preparing" },
  PREPARING: { status: "READY", label: "Mark ready" },
  READY: { status: "COMPLETED", label: "Hand over" },
};
function pickupDay(value) {
  const day = String(value || "").slice(0, 10);
  if (!day) return "No time set";
  if (day === indiaDate()) return "Today";
  if (day === indiaDate(1)) return "Tomorrow";
  const words = dayOf(day);
  return `${words.weekday}, ${words.day} ${words.month}`;
}

/** One pre-order for the manager: accept it, move it on, change its time or cancel it. */
export default function PreOrderCard({ order, onUpdated }) {
  const qc = useQueryClient();
  const [showNote, setShowNote] = useState(false);
  const [rescheduleOpen,setRescheduleOpen]=useState(false);
  const [noteInput, setNoteInput] = useState(order.adminNote ?? "");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["pre-orders"] });
    qc.invalidateQueries({ queryKey: ["orders"] });
    onUpdated?.();
  };

  const acceptMut = useMutation({
    mutationFn: ({ id, note }) => acceptPreOrder(id, note, order.locationId),
    onSuccess: () => {
      toast.success("Accepted — moved to kitchen queue");
      invalidate();
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message ?? "Failed to accept"),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, status, reason, paymentStatus }) => updatePreOrder(id, { status, reason, paymentStatus }, order.locationId),
    onSuccess: (_, { msg }) => {
      toast.success(msg ?? "Updated");
      invalidate();
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message ?? "Failed to update"),
  });

  const noteMut = useMutation({
    mutationFn: ({ id, note }) => updatePreOrder(id, { adminNote: note }, order.locationId),
    onSuccess: () => {
      toast.success("Note saved");
      setShowNote(false);
      invalidate();
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message ?? "Failed to save note"),
  });

  const isOverdue =
    order.status === "PRE_ORDERED" &&
    order.scheduledAt &&
    new Date(order.scheduledAt+"+05:30") < new Date();
  const isDone = ["COMPLETED", "CANCELLED"].includes(order.status);
  const loading =
    acceptMut.isPending || updateMut.isPending || noteMut.isPending;
  const isPaid = isOrderPaid(order);

  const cfg = isOverdue ? { label: "Late", tone: "LATE" } : (STATUS_CFG[order.status] ?? STATUS_CFG.PRE_ORDERED);

  const nextAction = NEXT_ACTION[order.status];
  const manualPay=order.paymentMethod==="PAY_AT_STALL";
  const blocked=(order.status==="PRE_ORDERED"&&!isPaid&&!manualPay)||(order.status==="ORDER_PLACED"&&order.scheduledAt?.slice(0,10)>indiaDate())||(order.status==="READY"&&!isPaid&&!manualPay);

  const handlePrimary = () => {
    if (loading) return;
    if (order.status === "PRE_ORDERED") {
      acceptMut.mutate({ id: order.id, note: noteInput || undefined });
    } else if (nextAction?.status) {
      const msgs = {
        PREPARING: "Preparation started",
        READY: "Order marked ready",
        COMPLETED: isPaid ? "Order handed over" : `Collected, ₹${amountOf(order)} paid`,
      };
      updateMut.mutate({
        id: order.id,
        status: nextAction.status,
        msg: msgs[nextAction.status],
      });
    }
  };

  return <article className="kp-card" data-tone={cfg.tone} aria-busy={loading || undefined}>
    <header><time dateTime={order.scheduledAt}><small>{pickupDay(order.scheduledAt)}</small>{pickupTime(order.scheduledAt)}</time><span>{cfg.label}</span></header>
    <div className="kp-who"><strong title={order.orderNumber}>{orderCall(order)}</strong><p>{order.userName || order.phone || "Guest"}<br /><b>₹{amountOf(order)}</b></p><span className="kp-paid" data-paid={isPaid || undefined}>{isPaid ? "Paid" : manualPay ? "Pay at pickup" : "Unpaid"}</span></div>
    <KitchenItems order={{ ...order, status: null }} locationId={order.locationId} />
    {order.adminNote && !showNote && <p className="kp-note">{order.adminNote}</p>}
    <div className="kp-do">
      {showNote && <><textarea value={noteInput} onChange={(event) => setNoteInput(event.target.value)} placeholder="A note for your team" aria-label="Note for your team" />
        <div className="kp-row"><button type="button" className="kq-quiet" onClick={() => setShowNote(false)}>Close</button><button type="button" className="kq-quiet" disabled={loading} onClick={() => noteMut.mutate({ id: order.id, note: noteInput })}>Save note</button></div></>}
      {manualPay && !isPaid && !isDone && order.status !== "READY" && <button type="button" className="kq-quiet" disabled={loading} onClick={() => { if (window.confirm(`Did you receive ₹${amountOf(order)}?`)) updateMut.mutate({ id: order.id, paymentStatus: "PAID", msg: "Payment recorded" }); }}>I received ₹{amountOf(order)}</button>}
      {!isDone && nextAction && <button type="button" className="kq-go" disabled={loading || blocked} onClick={handlePrimary}>{loading ? "Saving…" : order.status === "READY" && manualPay && !isPaid ? `Collected, ₹${amountOf(order)} received` : nextAction.label}</button>}
      {blocked && !isDone && <p>{order.status === "ORDER_PLACED" ? "You can start on the pickup day." : "The payment comes first."}</p>}
      {!isDone && <div className="kp-row">
        {["PRE_ORDERED", "ORDER_PLACED"].includes(order.status) && <button type="button" className="kq-quiet" onClick={() => setRescheduleOpen(true)}>Change time</button>}
        {order.phone && <a className="kq-quiet" data-icon href={`tel:${order.phone}`} aria-label="Call customer"><PhoneIcon size={20} aria-hidden="true" /></a>}
        <button type="button" className="kq-quiet" data-icon aria-label={order.adminNote ? "Edit note" : "Add a note"} onClick={() => { setNoteInput(order.adminNote ?? ""); setShowNote(true); }}><NotePencilIcon size={20} aria-hidden="true" /></button>
        {["PRE_ORDERED", "ORDER_PLACED", "PREPARING"].includes(order.status) && <button type="button" className="kq-quiet" data-icon data-danger disabled={loading} aria-label="Cancel pre-order" onClick={() => { const reason = window.prompt("Why are you cancelling this pre-order?"); if (reason?.trim()) updateMut.mutate({ id: order.id, status: "CANCELLED", reason: reason.trim(), msg: "Pre-order cancelled" }); }}><XCircleIcon size={21} aria-hidden="true" /></button>}
      </div>}
    </div>
    {rescheduleOpen && <PreOrderRescheduleDialog order={order} admin open={rescheduleOpen} onOpenChange={setRescheduleOpen} />}
  </article>;
}
PreOrderCard.propTypes = { order: PropTypes.object.isRequired, onUpdated: PropTypes.func };
