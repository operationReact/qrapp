import { useState } from "react";
import { CheckCircleIcon, CircleNotchIcon, CookingPotIcon, CurrencyInrIcon, HandWavingIcon } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import { isKitchenStaffOnly } from "@/lib/roles";
import { isOrderPaid } from "@/lib/utils";
import { orderCall } from "@/lib/liveOrder";
import { amountOf, canTick, doneCount, stageOf, STAGES, toneOf } from "@/lib/kitchenQueue";
import { useNextStage } from "@/hooks/useKitchenActions";
import PaymentConfirm from "./PaymentConfirm";

const ICONS = { NEW: CookingPotIcon, COOKING: CheckCircleIcon, READY: HandWavingIcon };

/** The one thing to do next with an order. A stall order is paid as it is collected, so that is one tap. */
export default function KitchenAction({ order, locationId, compact = false }) {
  const { user } = useAuth();
  const [asking, setAsking] = useState(false);
  const move = useNextStage(locationId);
  const stage = stageOf(order);
  if (!stage) return null;
  const { next, action, short } = STAGES[stage], Icon = ICONS[stage];
  const due = stage === "READY" && !isOrderPaid(order), atStall = due && order.paymentMethod === "PAY_AT_STALL";
  if (due) {
    // Kitchen staff cannot record payments, so tell them who can instead of offering a button that fails.
    if (isKitchenStaffOnly(user, locationId)) return <p className="kq-due">{compact ? "Manager collects payment" : <>Collect ₹{amountOf(order)} first. Ask your manager to record it.</>}</p>;
    if (!atStall) return <>
      <button type="button" className="kq-go" data-tone="PAY" data-compact={compact || undefined} onClick={() => setAsking(true)} aria-label={`Collect ₹${amountOf(order)} for order ${orderCall(order)}`}>
        {!compact && <CurrencyInrIcon size={20} weight="bold" aria-hidden="true" />}Collect ₹{amountOf(order)}
      </button>
      <PaymentConfirm order={order} locationId={locationId} open={asking} onOpenChange={setAsking} />
    </>;
  }
  const done = doneCount(order), of = order.items?.length ?? 0, partly = canTick(order) && done > 0;
  return <button type="button" className="kq-go" data-tone={atStall ? "PAY" : toneOf(order)} data-compact={compact || undefined} data-soft={(canTick(order) && done < of) || undefined} disabled={move.isPending} aria-busy={move.isPending}
    onClick={() => move.mutate({ orderId: order.id, status: next, call: orderCall(order), paid: atStall ? `₹${amountOf(order)}` : undefined })} aria-label={atStall ? `Collected and ₹${amountOf(order)} received, order ${orderCall(order)}` : `${action}, order ${orderCall(order)}`}>
    {move.isPending ? <CircleNotchIcon size={20} className="animate-spin" aria-hidden="true" /> : !compact && <Icon size={20} weight="bold" aria-hidden="true" />}
    {move.isPending ? (compact ? null : "Updating…") : atStall ? (compact ? `Collected ₹${amountOf(order)}` : `Collected, ₹${amountOf(order)} received`) : compact ? short : action}
    {partly && !move.isPending && <small>{compact ? `${done}/${of}` : `${done} of ${of} done`}</small>}
  </button>;
}
