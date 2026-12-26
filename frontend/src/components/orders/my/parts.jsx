import PropTypes from "prop-types";
import { useState } from "react";
import { ArrowCounterClockwiseIcon, CaretRightIcon, CookingPotIcon } from "@phosphor-icons/react";
import FastImage from "@/components/shared/FastImage";
import { baseURL } from "@/services";
import { formatOrderTime } from "@/components/orders/orderPresentation";
import { pickupLabel } from "@/components/PreOrderSchedulePicker";
import { isDue, nameOf, orderCall, paymentLine, progressOf, refundOf, rupees, shortDay, statusLabel, statusOf } from "@/lib/orderHistory";

const absolute = (url) => (/^https?:/.test(url) ? url : `${baseURL}${url}`);

export function Photo({ url, sizes = "64px" }) {
  const [failed, setFailed] = useState("");
  return url && failed !== url ? <FastImage className="mo-photo" src={absolute(url)} alt="" sizes={sizes} loading="lazy" onError={() => setFailed(url)} /> : <i className="mo-photo" aria-hidden="true"><CookingPotIcon weight="duotone" /></i>;
}
Photo.propTypes = { url: PropTypes.string, sizes: PropTypes.string };
export const photoOf = (order) => order.items?.find((item) => item.imageUrl)?.imageUrl;

export function Steps({ order }) {
  const { steps, now } = progressOf(order);
  return <ol className="mo-steps" aria-label={`Progress: ${statusLabel(order)}`} style={{ "--steps": steps.length }}>{steps.map((step, i) => <li key={step.key} data-on={i <= now || undefined} aria-current={i === now ? "step" : undefined}>{step.label}</li>)}</ol>;
}
Steps.propTypes = { order: PropTypes.object.isRequired };

/** Every ready number together, with one amount to pay. At the counter it turns into a sign to hold up. */
export function ReadyBoard({ orders, onOpen, onMore }) {
  const [sign, setSign] = useState(false);
  const due = orders.filter(isDue).reduce((sum, order) => sum + Number(order.total || 0), 0), shown = sign ? orders : orders.slice(0, 4), more = orders.length - shown.length;
  const places = new Set(orders.map((order) => order.locationName)).size;
  return <section className="mo-board" data-sign={sign || undefined} data-testid="ready-board" aria-label="Ready to collect">
    <h2><i aria-hidden="true" />{sign ? "Show this at the counter" : "Ready to collect"}</h2>
    {places === 1 && orders[0].locationName && <p>{orders[0].locationName}</p>}
    <ul>{shown.map((order) => { const day = shortDay(order.createdAt); return <li key={order.id}><button type="button" onClick={() => onOpen(order.id)} aria-label={`Order ${orderCall(order)}, ${nameOf(order)}`}>
      <span><strong>{orderCall(order)}</strong><Photo url={photoOf(order)} /></span><span className="mo-board-name">{nameOf(order)}</span>
      {(places > 1 || day !== "Today") && <small>{[places > 1 && order.locationName, day !== "Today" && day].filter(Boolean).join(", ")}</small>}</button></li>; })}</ul>
    {more > 0 && <button type="button" className="mo-board-more" onClick={onMore}>{more} more ready</button>}
    <div className="mo-board-pay"><p>{due ? <>Pay at the stall<strong>{rupees(due)}</strong></> : <>Nothing to pay<strong>All paid</strong></>}</p><button type="button" aria-pressed={sign} onClick={() => setSign(!sign)}>{sign ? "Done" : "I’m at the counter"}</button></div>
  </section>;
}
ReadyBoard.propTypes = { orders: PropTypes.array.isRequired, onOpen: PropTypes.func.isRequired, onMore: PropTypes.func.isRequired };

/** Orders on the way, small, for the All view. */
export function OnTheWay({ orders, onOpen }) {
  return <ul className="mo-way">{orders.map((order) => <li key={order.id} data-status={statusOf(order)}><button type="button" onClick={() => onOpen(order.id)}><Photo url={photoOf(order)} />
    <span><strong>{orderCall(order)} {statusLabel(order)}</strong><span>{order.preOrder && order.scheduledAt ? pickupLabel(order.scheduledAt) : nameOf(order)}</span></span></button></li>)}</ul>;
}
OnTheWay.propTypes = { orders: PropTypes.array.isRequired, onOpen: PropTypes.func.isRequired };

export function ActiveCard({ order, onOpen }) {
  return <button type="button" className="mo-card" data-testid="customer-order-card" data-status={statusOf(order)} onClick={() => onOpen(order.id)}>
    <span className="mo-card-top"><Photo url={photoOf(order)} /><span><strong>{nameOf(order)}</strong><span>{rupees(order.total)}, {paymentLine(order).toLowerCase()}</span></span><b>{orderCall(order)}</b></span>
    {order.preOrder && order.scheduledAt && <span className="mo-card-pickup">Pickup {pickupLabel(order.scheduledAt)}</span>}
    <Steps order={order} />
  </button>;
}
ActiveCard.propTypes = { order: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };

/** One past order: what it was, how it ended, and for a cancelled one where the money is. */
export function PastRow({ order, withDay, reorder, onOpen, onReorder }) {
  const refund = refundOf(order), when = withDay ? shortDay(order.createdAt) : formatOrderTime(order.createdAt);
  return <li className="mo-row" data-testid="customer-order-card" data-status={statusOf(order)}>
    <button type="button" className="mo-row-main" onClick={() => onOpen(order.id)}><Photo url={photoOf(order)} /><span><strong>{nameOf(order)}</strong><span><b>{statusLabel(order)}</b>{when && `, ${when}`}</span></span><em>{rupees(order.total)}</em></button>
    {reorder && <button type="button" className="mo-again" aria-label={`Order ${nameOf(order)} again`} onClick={() => onReorder(order)}><ArrowCounterClockwiseIcon weight="bold" /></button>}
    {refund && <button type="button" className="mo-refund" data-tone={refund.tone} onClick={() => onOpen(order.id)}><span>{refund.line}</span>{refund.steps.length > 0 && <CaretRightIcon weight="bold" aria-hidden="true" />}</button>}
  </li>;
}
PastRow.propTypes = { order: PropTypes.object.isRequired, withDay: PropTypes.bool, reorder: PropTypes.bool, onOpen: PropTypes.func.isRequired, onReorder: PropTypes.func.isRequired };
