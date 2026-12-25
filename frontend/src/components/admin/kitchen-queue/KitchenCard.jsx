import { PhoneIcon } from "@phosphor-icons/react";
import { orderCall } from "@/lib/liveOrder";
import { isOrderPaid } from "@/lib/utils";
import { amountOf, isLate, stageOf, STAGES, timeWords, waited } from "@/lib/kitchenQueue";
import KitchenItems from "./KitchenItems";
import KitchenAction from "./KitchenAction";

export function phoneOf(value) {
  const digits = String(value ?? "").replace(/\D/g, ""), local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (local.length === 10) return { label: `+91 ${local.slice(0, 5)} ${local.slice(5)}`, href: `tel:+91${local}` };
  return digits.length > 5 ? { label: String(value).trim(), href: `tel:+${digits}` } : null;
}

/** One order as a compact row: number and age on the left, food and the one next step on the right. */
export default function KitchenCard({ order, locationId, onOpen }) {
  const stage = stageOf(order), paid = isOrderPaid(order), phone = phoneOf(order.phone), late = isLate(order), name = order.userName || "Guest";
  return <article className="kq-card" data-stage={stage} data-late={late || undefined}
    onClick={(event) => { if (!event.target.closest("button,a,[role=dialog]") && event.currentTarget.contains(event.target)) onOpen(order.id); }}>
    <button type="button" className="kq-token" onClick={() => onOpen(order.id)} aria-label={`Order ${orderCall(order)}, ${STAGES[stage]?.label}, ${timeWords(order)}. Open details`}>
      <strong title={order.orderNumber}>{orderCall(order)}</strong>
      <span>{waited(order.stageAgeMinutes)}{late && " late"}</span>
    </button>
    <KitchenItems order={order} locationId={locationId} />
    {phone ? <a className="kq-call" href={phone.href} aria-label={`Call ${name}, ${phone.label}`}><PhoneIcon size={18} aria-hidden="true" /></a> : <span />}
    <div className="kq-foot">
      <p><span>{name}</span><span>₹{amountOf(order)}, <b data-paid={paid || undefined}>{paid ? "paid" : "not paid"}</b></span></p>
      <KitchenAction order={order} locationId={locationId} compact />
    </div>
  </article>;
}
