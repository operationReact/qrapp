import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  acceptPartyOrderEstimate,
  rejectPartyOrderEstimate,
  payPartyOrderAdvance,
  payPartyOrderBalance,
  requestPartyOrderCallback,
  cancelMyPartyOrder,
} from "@/services/party-order-service";
import { toast } from "sonner";
import CountdownTimer from "@/components/CountdownTimer";
import CustomerHallPhotoUpload from "@/components/CustomerHallPhotoUpload";
import { hasPhotoSharing } from "@/lib/loginOptions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import {
  CalendarIcon,
  UsersIcon,
  MapPinIcon,
  PhoneIcon,
  ForkKnifeIcon,
  CheckCircleIcon,
  PhoneCallIcon,
  ConfettiIcon,
} from "@phosphor-icons/react";

const ADMIN_PHONE = import.meta.env.VITE_ADMIN_PHONE || "";

function formatDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatCurrency(v) {
  if (v == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(v);
}

const STATUS_STYLES = {
  NEW: "bg-sky-50 text-sky-700 border-sky-200",
  UNDER_REVIEW: "bg-orange-50 text-orange-700 border-orange-200",
  PENDING_ESTIMATE: "bg-amber-50 text-amber-700 border-amber-200",
  ESTIMATE_SENT: "bg-violet-50 text-violet-700 border-violet-200",
  ESTIMATE_EXPIRED: "bg-red-50 text-red-700 border-red-200",
  ADVANCE_PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  CONFIRMED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-red-50 text-red-700 border-red-200",
  CANCELLED: "bg-zinc-100 text-zinc-500 border-zinc-200",
  DELIVERED: "bg-blue-50 text-blue-700 border-blue-200",
  COMPLETED: "bg-green-50 text-green-700 border-green-200",
};

const STATUS_LABEL = {
  NEW: "Submitted",
  UNDER_REVIEW: "Under Review",
  PENDING_ESTIMATE: "Awaiting Estimate",
  ESTIMATE_SENT: "Estimate Ready",
  ESTIMATE_EXPIRED: "Estimate Expired",
  ADVANCE_PENDING: "Advance Pending",
  CONFIRMED: "Booking Confirmed",
  REJECTED: "Estimate Rejected",
  CANCELLED: "Cancelled",
  DELIVERED: "Delivered — Balance Due",
  COMPLETED: "Completed",
};

function StatusBadge({ status }) {
  const cls =
    STATUS_STYLES[status] ?? "bg-zinc-100 text-zinc-600 border-zinc-200";
  return (
    <Badge className={cn("h-6", cls)}>
      {STATUS_LABEL[status] ?? status?.replace(/_/g, " ") ?? "—"}
    </Badge>
  );
}

export default function UserPartyOrderCard({ order }) {
  const queryClient = useQueryClient();
  const [confirmAction, setConfirmAction] = useState(null);
  const [showAllItems, setShowAllItems] = useState(false);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["my-party-orders"] });

  const acceptMut = useMutation({
    mutationFn: () => acceptPartyOrderEstimate(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Estimate accepted! Please pay the advance.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to accept estimate"),
  });

  const rejectMut = useMutation({
    mutationFn: () => rejectPartyOrderEstimate(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Estimate rejected.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to reject estimate"),
  });

  const payMut = useMutation({
    mutationFn: () => payPartyOrderAdvance(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Advance recorded. Booking is now confirmed.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to process payment"),
  });

  const callbackMut = useMutation({
    mutationFn: () => requestPartyOrderCallback(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Callback requested. Our team will contact you shortly.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to request callback"),
  });

  const cancelMut = useMutation({
    mutationFn: () => cancelMyPartyOrder(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Order cancelled.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to cancel order"),
  });

  const payBalanceMut = useMutation({
    mutationFn: () => payPartyOrderBalance(order.id),
    onSuccess: () => {
      return invalidate().then(() => {
      toast.success("Balance recorded. Order is now completed.");
      });
    },
    onError: (e) =>
      toast.error(e?.response?.data?.message || "Failed to process balance payment"),
  });

  const status = order.status;
  const total = order.estimatedTotalAmount ?? order.estimatedAmount;
  const advance = order.advanceRequiredAmount ?? (total == null ? null : Number(total) * .3);
  const balance = order.balanceAmount;
  const menu = Array.isArray(order.menuItems) ? order.menuItems : [];
  const quotes = (Array.isArray(order.menuItemDetails) ? order.menuItemDetails : []).filter(item => item.quotedPrice != null);
  const stage = {NEW:0, UNDER_REVIEW:0, PENDING_ESTIMATE:0, ESTIMATE_SENT:1, ADVANCE_PENDING:1, CONFIRMED:2, DELIVERED:2, COMPLETED:3}[status];
  const canCancel = ["NEW","UNDER_REVIEW","PENDING_ESTIMATE","ESTIMATE_SENT"].includes(status);
  const canContact = !["CONFIRMED","CANCELLED","COMPLETED"].includes(status);
  const busy = [acceptMut, rejectMut, payMut, payBalanceMut, callbackMut, cancelMut].some(m => m.isPending);
  const validAmount = value => value != null && Number.isFinite(Number(value)) && Number(value) >= 0;
  const event = order.eventType ? (/event$/i.test(order.eventType) ? order.eventType : order.eventType + " Event") : "Party order";
  const actions = {
    accept: { title: "Accept estimate?", description: "Accept " + formatCurrency(total) + " and proceed to advance payment.", label: "Accept estimate", mutation: acceptMut },
    reject: { title: "Reject estimate?", description: "This closes your catering request.", label: "Reject estimate", mutation: rejectMut },
    advance: { title: "Confirm advance?", description: "Record advance of " + formatCurrency(advance) + ". Only confirm if already paid; this action does not charge your payment method.", label: "Confirm advance", mutation: payMut },
    balance: { title: "Confirm balance?", description: "Record balance of " + formatCurrency(balance) + ". Only confirm if already paid; this action does not charge your payment method.", label: "Confirm balance", mutation: payBalanceMut },
    cancel: { title: "Cancel party order?", description: "This cancels your catering request.", label: "Cancel order", mutation: cancelMut },
  };
  const confirmation = actions[confirmAction];
  const expired = order.estimateExpiresAt && Date.parse(order.estimateExpiresAt) <= Date.now();

  return <>
    <article className="bb-party-card" data-testid="customer-party-order-card">
      <div className="bb-party-card-top">
        <span className="bb-party-event-icon"><ConfettiIcon size={21} weight="duotone"/></span>
        <div className="bb-party-title">
          <small>Booking #{order.id}</small>
          <h2>{event}</h2>
        </div>
        {!validAmount(total) && Number(order.quotedTotal) > 0 && <div className="bb-party-total"><small>Price shown</small><strong>{formatCurrency(order.quotedTotal)}</strong></div>}
        {validAmount(total) && <div className="bb-party-total"><small>{status === "COMPLETED" ? "Total" : "Estimate"}</small><strong>{formatCurrency(total)}</strong></div>}
      </div>
      <div className="bb-party-status"><StatusBadge status={status}/>{order.callbackRequested && <span className="bb-party-callback"><CheckCircleIcon size={14}/> Callback requested</span>}</div>
      <div className="bb-party-meta">
        <span><CalendarIcon size={16}/>{formatDate(order.eventDateTime)}</span>
        <span><UsersIcon size={16}/>{order.numberOfPeople ?? "—"} guests</span>
        {order.venue && <span className="bb-party-venue"><MapPinIcon size={16}/>{order.venue}</span>}
      </div>
      {menu.length > 0 && <div className="bb-party-menu"><ForkKnifeIcon size={16}/><div><p>{(showAllItems ? menu : menu.slice(0,3)).join(" · ")}</p>{menu.length > 3 && <button className="bb-party-link" onClick={()=>setShowAllItems(v=>!v)}>{showAllItems ? "Show less" : "+" + (menu.length-3) + " more"}</button>}</div></div>}
      {stage != null && <ol className="bb-order-progress bb-party-progress" aria-label="Booking progress">
        {["Request","Estimate","Booking","Complete"].map((label,i)=><li key={label} data-state={stage>i || status==="COMPLETED"?"done":stage===i?"current":"pending"} aria-current={stage===i?"step":undefined}><span className="bb-order-progress-track"/>{label}</li>)}
      </ol>}
      {status === "ESTIMATE_SENT" && <section className="bb-party-panel">
        <div className="bb-party-panel-head"><strong>Review estimate</strong>{validAmount(advance)&&<span>Advance {formatCurrency(advance)}</span>}</div>
        {order.estimateExpiresAt && <CountdownTimer targetDate={order.estimateExpiresAt} label="Expires in" expiredLabel="Expired"/>}
        {(quotes.length>0 || order.estimateNote) && <details className="bb-party-details"><summary>Quote details</summary>{quotes.length>0&&<p className="bb-party-muted">Price per guest</p>}{quotes.map((item,i)=><div className="bb-party-line" key={item.id??i}><span>{item.itemName}</span><strong>{formatCurrency(item.quotedPrice)}</strong></div>)}{order.estimateNote&&<p>{order.estimateNote}</p>}</details>}
        <div className="bb-party-panel-actions"><Button variant="outline" disabled={busy} onClick={()=>setConfirmAction("reject")}>Reject</Button><Button disabled={busy||expired||!validAmount(total)} onClick={()=>setConfirmAction("accept")}>Accept estimate</Button></div>
      </section>}
      {status === "ADVANCE_PENDING" && <section className="bb-party-panel bb-party-payment">
        <div className="bb-party-panel-head"><div><strong>Advance due</strong></div><strong className="bb-party-due">{formatCurrency(advance)}</strong></div>
        <Button disabled={busy||!validAmount(advance)} onClick={()=>setConfirmAction("advance")}>{payMut.isPending ? "Processing…" : "Confirm advance · "+formatCurrency(advance)}</Button>
        <p className="bb-party-muted">Payment confirmation only · no online charge</p>
      </section>}
      {status === "CONFIRMED" && <section className="bb-party-panel bb-party-confirmed"><p><CheckCircleIcon size={17}/> Booking confirmed. Our team will contact you.</p>{order.eventCountdownStarted&&order.eventDateTime&&<CountdownTimer targetDate={order.eventDateTime} label="Event starts in" expiredLabel="Event date passed"/>}</section>}
      {status === "DELIVERED" && <section className="bb-party-panel bb-party-payment">
        <div className="bb-party-panel-head"><div><strong>Balance due</strong><p>Advance recorded: {formatCurrency(order.advancePaidAmount)}</p></div><strong className="bb-party-due">{formatCurrency(balance)}</strong></div>
        <Button disabled={busy||!validAmount(balance)} onClick={()=>setConfirmAction("balance")}>{payBalanceMut.isPending?"Processing…":"Confirm balance · "+formatCurrency(balance)}</Button>
        <p className="bb-party-muted">Payment confirmation only · no online charge</p>
      </section>}
      {hasPhotoSharing() && <CustomerHallPhotoUpload order={order}/>}
      {order.specialNotes && <details className="bb-party-details"><summary>Your note</summary><p>{order.specialNotes}</p></details>}
      {(canContact && (ADMIN_PHONE || !order.callbackRequested) || canCancel) && <div className="bb-party-actions">
        {canContact && ADMIN_PHONE && <a href={"tel:"+ADMIN_PHONE}><PhoneIcon size={16}/> Call admin</a>}
        {canContact && !order.callbackRequested && <button disabled={busy} onClick={()=>callbackMut.mutate()}><PhoneCallIcon size={16}/>{callbackMut.isPending?"Requesting…":"Request callback"}</button>}
        {canCancel && <button disabled={busy} onClick={()=>setConfirmAction("cancel")}>Cancel order</button>}
      </div>}
    </article>
    <AlertDialog open={!!confirmation} onOpenChange={open=>{if(!open)setConfirmAction(null)}}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader><AlertDialogTitle>{confirmation?.title}</AlertDialogTitle><AlertDialogDescription>{confirmation?.description}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Go back</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={()=>{confirmation?.mutation.mutate();setConfirmAction(null)}}>{confirmation?.label}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
