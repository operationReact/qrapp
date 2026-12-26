import PropTypes from "prop-types";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowCounterClockwiseIcon, CalendarPlusIcon, CaretRightIcon, CheckIcon, CookingPotIcon, HandbagIcon, HeartIcon, PaperPlaneTiltIcon, ReceiptIcon, XIcon } from "@phosphor-icons/react";
import FastImage from "@/components/shared/FastImage";
import { baseURL } from "@/services";
import { formatOrderTime } from "@/components/orders/orderPresentation";
import { pickupLabel } from "@/components/PreOrderSchedulePicker";
import { favouriteOf, firstName, isDue, itemsText, nameOf, nowLine, orderCall, paymentLine, progressOf, refundOf, refundsWaiting, rupees, shortDay, statusLabel, statusOf, UNPAID_NOTE } from "@/lib/orderHistory";

const absolute = (url) => (/^https?:/.test(url) ? url : `${baseURL}${url}`);

export function Photo({ url, sizes = "64px" }) {
  const [failed, setFailed] = useState("");
  return url && failed !== url ? <FastImage className="mo-photo" src={absolute(url)} alt="" sizes={sizes} loading="lazy" onError={() => setFailed(url)} /> : <i className="mo-photo" aria-hidden="true"><CookingPotIcon weight="duotone" /></i>;
}
Photo.propTypes = { url: PropTypes.string, sizes: PropTypes.string };
export const photoOf = (order) => order.items?.find((item) => item.imageUrl)?.imageUrl;

const ICONS = { PRE_ORDERED: PaperPlaneTiltIcon, ORDER_PLACED: ReceiptIcon, PREPARING: CookingPotIcon, READY: HandbagIcon };

export function Steps({ order }) {
  const { steps, now } = progressOf(order);
  return <ol className="mo-steps" aria-label={`Progress: ${statusLabel(order)}`} style={{ "--steps": steps.length }}>{steps.map((step, i) => <li key={step.key} data-on={i <= now || undefined} aria-current={i === now ? "step" : undefined}><StepIcon name={step.key} on={i <= now} />{step.label}</li>)}</ol>;
}
Steps.propTypes = { order: PropTypes.object.isRequired };

function StepIcon({ name, on }) { const Icon = ICONS[name]; return <i aria-hidden="true"><Icon weight={on ? "fill" : "regular"} /></i>; }
StepIcon.propTypes = { name: PropTypes.string.isRequired, on: PropTypes.bool };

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
export function OnTheWay({ orders, onOpen, onMore }) {
  const shown = orders.length > 5 ? orders.slice(0, 4) : orders;
  return <><ul className="mo-way">{shown.map((order) => <li key={order.id} data-status={statusOf(order)}><button type="button" onClick={() => onOpen(order.id)}><Photo url={photoOf(order)} />
    <span><strong>{orderCall(order)} {statusLabel(order)}</strong><span>{order.preOrder && order.scheduledAt ? pickupLabel(order.scheduledAt) : nameOf(order)}</span></span></button></li>)}</ul>
    {orders.length > shown.length && <button type="button" className="mo-way-more" onClick={onMore}>{orders.length - shown.length} more on the way<CaretRightIcon weight="bold" aria-hidden="true" /></button>}</>;
}
OnTheWay.propTypes = { orders: PropTypes.array.isRequired, onOpen: PropTypes.func.isRequired, onMore: PropTypes.func.isRequired };

export function ActiveCard({ order, onOpen }) {
  const day = shortDay(order.createdAt), time = formatOrderTime(order.createdAt);
  return <button type="button" className="mo-card" data-testid="customer-order-card" data-status={statusOf(order)} onClick={() => onOpen(order.id)}>
    <span className="mo-card-now"><strong>{nowLine(order)}</strong><b>{orderCall(order)}</b></span>
    <span className="mo-card-top"><Photo url={photoOf(order)} /><span><strong>{nameOf(order)}</strong><span>{[day, time].filter(Boolean).join(", ")}</span><span className="mo-card-pay" data-due={isDue(order) || undefined}>{rupees(order.total)}, {paymentLine(order).toLowerCase()}</span></span></span>
    {order.preOrder && order.scheduledAt && <span className="mo-card-pickup">Pickup {pickupLabel(order.scheduledAt)}</span>}
    {statusOf(order) === "UNPAID" ? <span className="mo-card-note">{UNPAID_NOTE}</span> : <Steps order={order} />}
  </button>;
}
ActiveCard.propTypes = { order: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };

/** One past order: what it was, how it ended, and for a cancelled one where the money is. */
export function PastRow({ order, withDay, reorder, onOpen, onReorder }) {
  const status = statusOf(order), refund = refundOf(order), unpaid = refund?.tone === "none", when = withDay ? shortDay(order.createdAt) : formatOrderTime(order.createdAt);
  return <li className="mo-row" data-testid="customer-order-card" data-status={status}>
    <button type="button" className="mo-row-main" onClick={() => onOpen(order.id)}><span className="mo-face"><Photo url={photoOf(order)} /><i aria-hidden="true">{status === "CANCELLED" ? <XIcon weight="bold" /> : <CheckIcon weight="bold" />}</i></span>
      <span><strong>{firstName(order)}</strong><span><b>{statusLabel(order)}</b>{[when, itemsText(order), unpaid && "nothing was paid"].filter(Boolean).map((part) => `, ${part.replaceAll(" ", "\u00a0")}`).join("")}</span></span><em>{rupees(order.total)}</em></button>
    {reorder ? <button type="button" className="mo-again" aria-label={`Order ${nameOf(order)} again`} onClick={() => onReorder(order)}><ArrowCounterClockwiseIcon weight="bold" /></button>
      : order.preOrder && <Link to="/pre-orders" className="mo-again" aria-label={`Pre-order ${nameOf(order)} again`}><CalendarPlusIcon weight="bold" /></Link>}
    {refund && !unpaid && <button type="button" className="mo-refund" data-tone={refund.tone} onClick={() => onOpen(order.id)}><span>{refund.line}</span><CaretRightIcon weight="bold" aria-hidden="true" /></button>}
  </li>;
}
PastRow.propTypes = { order: PropTypes.object.isRequired, withDay: PropTypes.bool, reorder: PropTypes.bool, onOpen: PropTypes.func.isRequired, onReorder: PropTypes.func.isRequired };

const Faces = ({ orders }) => <span className="mo-faces" aria-hidden="true">{[...new Set(orders.map(photoOf).filter(Boolean))].slice(0, 3).map((url) => <Photo key={url} url={url} />)}</span>;
Faces.propTypes = { orders: PropTypes.array.isRequired };

/** The one thing worth knowing about a list of past orders, before the list. */
export function Summary({ orders, cancelled }) {
  if (cancelled) { const waiting = refundsWaiting(orders); return <section className="mo-sum" data-kind={waiting ? "going" : "calm"}><div><strong>{waiting ? `${rupees(waiting)} is coming back to you` : "No refunds waiting"}</strong><p>{waiting ? "Tap an order to see where it is." : "Everything here is settled."}</p></div><Faces orders={orders} /></section>; }
  const favourite = favouriteOf(orders), total = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  return <section className="mo-sum" data-kind="done"><div><strong>{orders.length === 1 ? "1 order enjoyed" : `${orders.length} orders enjoyed`}</strong><p>{favourite ? <><HeartIcon weight="fill" aria-hidden="true" />{favourite.name}, {favourite.count} times</> : `${rupees(total)} in all`}</p></div><Faces orders={orders} /></section>;
}
Summary.propTypes = { orders: PropTypes.array.isRequired, cancelled: PropTypes.bool };
