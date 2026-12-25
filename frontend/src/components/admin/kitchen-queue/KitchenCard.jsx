import { PhoneIcon } from "@phosphor-icons/react";
import { orderCall } from "@/lib/liveOrder";
import { isOrderPaid } from "@/lib/utils";
import { amountOf, isLate, stageOf, STAGES, timeWords } from "@/lib/kitchenQueue";
import KitchenItems from "./KitchenItems";
import KitchenAction from "./KitchenAction";

export function phoneOf(value) {
  const digits = String(value ?? "").replace(/\D/g, ""), local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (local.length === 10) return { label: `+91 ${local.slice(0, 5)} ${local.slice(5)}`, href: `tel:+91${local}` };
  return digits.length > 5 ? { label: String(value).trim(), href: `tel:+${digits}` } : null;
}

export default function KitchenCard({ order, locationId, onOpen }) {
  const stage = stageOf(order), paid = isOrderPaid(order), phone = phoneOf(order.phone);
  return <article className="kq-card" data-stage={stage} data-late={isLate(order) || undefined}
    onClick={(event) => { if (!event.target.closest("button,a,[role=dialog]") && event.currentTarget.contains(event.target)) onOpen(order.id); }}>
    <button type="button" className="kq-top" onClick={() => onOpen(order.id)} aria-label={`Order ${orderCall(order)}, ${STAGES[stage]?.label}, ${timeWords(order)}. Open details`}>
      <strong title={order.orderNumber}>{orderCall(order)}</strong>
      <span className="kq-state"><b>{STAGES[stage]?.label}</b><span>{timeWords(order)}</span></span>
      <span className="kq-money"><b>₹{amountOf(order)}</b><span data-paid={paid || undefined}>{paid ? "Paid" : "Not paid"}</span></span>
    </button>
    <KitchenItems order={order} locationId={locationId} />
    <div className="kq-who">
      <span>{order.userName || "Guest"}</span>
      {phone && <a href={phone.href} aria-label={`Call ${order.userName || "customer"}, ${phone.label}`}><PhoneIcon size={16} weight="fill" aria-hidden="true" />{phone.label}</a>}
    </div>
    <KitchenAction order={order} locationId={locationId} />
  </article>;
}
