import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CaretDownIcon, XIcon } from "@phosphor-icons/react";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { FormNotice } from "@/components/ui/form-notice";
import { formatOrderDate, formatOrderTime } from "@/components/orders/orderPresentation";
import { pickupLabel } from "@/components/PreOrderSchedulePicker";
import { parseApiError } from "@/lib/api-error-parser";
import { canReorder, isActive, orderCall, paymentLine, refundDetails, refundOf, rupees, statusLabel, statusOf, UNPAID_NOTE } from "@/lib/orderHistory";
import { cancelMyOrder, downloadInvoice } from "@/services/order-service";
import { Photo, Steps } from "./parts";

const stamp = (value) => (value ? [formatOrderDate(value), formatOrderTime(value)].filter(Boolean).join(", ") : "");

function VegMark({ veg }) {
  return typeof veg === "boolean" ? <i className="mo-veg" data-veg={veg} role="img" aria-label={veg ? "Vegetarian" : "Non-vegetarian"} /> : null;
}
VegMark.propTypes = { veg: PropTypes.bool };

function Refund({ order }) {
  const refund = refundOf(order), details = refundDetails(order);
  if (!refund) return null;
  return <section className="mo-money" data-tone={refund.tone}><h3>{refund.line}</h3>
    {refund.steps.length > 0 && <ol>{refund.steps.map((step) => <li key={step.label} data-done={step.done || undefined}><strong>{step.label}</strong><span>{step.text || stamp(step.at)}</span></li>)}</ol>}
    {refund.note && <p>{refund.note}</p>}
    {refund.steps.length > 0 && details.length > 0 && <details><summary>Refund details<CaretDownIcon weight="bold" aria-hidden="true" /></summary><dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details>}
  </section>;
}
Refund.propTypes = { order: PropTypes.object.isRequired };

/** Everything about one order, and everything that can be done with it. */
export default function OrderSheet({ order, onClose, onReorder, onReschedule }) {
  const [asking, setAsking] = useState(false), cache = useQueryClient(), navigate = useNavigate();
  const cancel = useMutation({
    mutationFn: () => cancelMyOrder(order.id),
    onSettled: () => { setAsking(false); cache.invalidateQueries({ queryKey: ["orders", "my"] }); cache.invalidateQueries({ queryKey: ["wallet"] }); }, // a wallet order is refunded at once
  });
  const invoice = useMutation({ mutationFn: async () => {
    const url = URL.createObjectURL(await downloadInvoice(order.id)), link = document.createElement("a");
    link.href = url; link.download = `BroAndBro-Invoice-${order.orderNumber || order.id}.pdf`; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  } });
  const status = statusOf(order), items = order.items || [], open = order.cancellable && isActive(order), paid = String(order.paymentStatus).toUpperCase() === "PAID";
  return <Drawer open onOpenChange={(next) => { if (!next && !cancel.isPending) onClose(); }}>
    <DrawerContent className="mo-sheet" data-status={status}>
      <div className="mo-sheet-body">
        <header><DrawerTitle className="mo-sheet-number">{orderCall(order)}</DrawerTitle><p><strong>{statusLabel(order)}</strong><span>{stamp(order.createdAt)}</span></p><DrawerClose className="mo-round" aria-label="Close"><XIcon weight="bold" /></DrawerClose></header>
        <DrawerDescription className="mo-sheet-where">{order.locationName}<span>{order.orderNumber}</span></DrawerDescription>
        {status === "UNPAID" ? <p className="mo-unpaid">{UNPAID_NOTE}</p> : isActive(order) && <Steps order={order} />}
        {order.preOrder && order.scheduledAt && <section className="mo-pickup"><p>Pickup<strong>{pickupLabel(order.scheduledAt)}</strong></p>{open && status !== "UNPAID" && <button type="button" onClick={() => onReschedule(order)}>Change time</button>}</section>}
        <Refund order={order} />
        {items.length ? <ul className="mo-items">{items.map((item, i) => <li key={`${item.itemId ?? item.name}-${i}`}><Photo url={item.imageUrl} /><VegMark veg={item.isVeg} /><span>{item.name || "Item"} <small>× {item.quantity}</small></span><strong>{rupees((item.price || 0) * (item.quantity || 0))}</strong></li>)}</ul> : <p className="mo-items-none">Item details aren’t available.</p>}
        <p className="mo-total"><span>{paymentLine(order)}</span><strong>{rupees(order.total)}</strong></p>
        {cancel.isError && <FormNotice title="Not cancelled">{parseApiError(cancel.error).message || "Please try again."}</FormNotice>}
        {invoice.isError && <FormNotice title="Couldn’t download the invoice">Please try again.</FormNotice>}
        {asking && open ? <section className="mo-ask" role="group" aria-label="Cancel this order?"><h3>Cancel this order?</h3><p>{!paid ? "You have not paid yet, so there is nothing to refund." : order.paymentMethod === "WALLET" ? "The money goes back to your wallet at once." : "Your payment will be refunded."}</p>
          <div><button type="button" disabled={cancel.isPending} onClick={() => setAsking(false)}>Keep it</button><button type="button" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{cancel.isPending ? "Cancelling…" : "Yes, cancel"}</button></div></section>
          : <div className="mo-do">
            {canReorder(order) && <button type="button" className="mo-main" onClick={() => onReorder(order)}>Order again</button>}
            {order.preOrder && !isActive(order) && <Link to="/pre-orders" className="mo-main">Pre-order again</Link>}
            {order.invoiceAvailable && status === "COMPLETED" && <button type="button" disabled={invoice.isPending} onClick={() => invoice.mutate()}>{invoice.isPending ? "Downloading…" : "Invoice"}</button>}
            <button type="button" onClick={() => navigate({ to: "/support/new", search: { type: "COMPLAINT", orderId: String(order.id) } })}>Get help</button>
            {open && <button type="button" className="mo-stop" onClick={() => { cancel.reset(); setAsking(true); }}>Cancel order</button>}
          </div>}
      </div>
    </DrawerContent>
  </Drawer>;
}
OrderSheet.propTypes = { order: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired, onReorder: PropTypes.func.isRequired, onReschedule: PropTypes.func.isRequired };
