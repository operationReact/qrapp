import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CaretDownIcon, CheckIcon, CookingPotIcon, CopyIcon, HandbagIcon, MapPinIcon, PaperPlaneTiltIcon, ReceiptIcon, WalletIcon, XIcon } from "@phosphor-icons/react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { FormNotice } from "@/components/ui/form-notice";
import { OperatorBadge } from "@/components/FoodCourtCard";
import FastImage from "@/components/shared/FastImage";
import { pickupLabel } from "@/components/PreOrderSchedulePicker";
import { formatOrderTime } from "@/components/orders/orderPresentation";
import { useLocation as useFoodCourt } from "@/context/LocationContext";
import { freshLocation, operatorNameOf, placeOf } from "@/lib/foodCourtIdentity";
import { burned, markShown, orderCall } from "@/lib/liveOrder";
import { canCancel, headline, isPaid, itemsLine, paymentLine, statusOf, stepsOf } from "@/lib/orderPlaced";
import { parseApiError } from "@/lib/api-error-parser";
import { cancelMyOrder } from "@/services/order-service";
import { baseURL } from "@/services";
import Cloche from "./Cloche";
import Confetti from "./Confetti";
import ScratchCode from "./ScratchCode";
import { useOrder } from "./useOrder";
import "@/styles/order-placed.css";

const ICONS = { PRE_ORDERED: PaperPlaneTiltIcon, ORDER_PLACED: ReceiptIcon, PREPARING: CookingPotIcon, READY: HandbagIcon };
const absolute = (url) => (/^https?:/.test(url) ? url : `${baseURL}${url}`);

function useCopy() {
  const [copied, setCopied] = useState("");
  useEffect(() => { if (!copied) return undefined; const timer = setTimeout(() => setCopied(""), 1800); return () => clearTimeout(timer); }, [copied]);
  return [copied, async (text) => { try { await navigator.clipboard.writeText(text); setCopied(text); } catch { /* the number is on the screen to read */ } }];
}

/** The gold line creeps on between updates, so the page never looks stuck. */
function useBurned(order, updatedAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(timer); }, []);
  return burned(order, updatedAt ? Math.max(0, (now - updatedAt) / 1000) : 0);
}

function Steps({ order, checkout, updatedAt }) {
  const { steps, now } = stepsOf(order, checkout), part = useBurned(order, updatedAt), first = steps.length === 4 ? 1 : 0;
  if (now < 0) return null;
  // `burned` runs over Placed, Cooking, Ready. A pre-order has one step before those.
  const done = now < first ? .12 : now >= steps.length - 1 ? 1 : (first + part * 2) / (steps.length - 1);
  return <ol className="op-steps" style={{ "--steps": steps.length, "--done": done }} aria-label="Order progress">
    {steps.map(({ key, label, at }, i) => { const Icon = ICONS[key]; return <li key={key} data-status={key} data-state={i < now ? "done" : i === now ? "now" : "next"} aria-current={i === now ? "step" : undefined}>
      <span><Icon size={21} weight={i <= now ? "fill" : "regular"} aria-hidden="true" /></span><b>{label}</b><time>{i <= now ? formatOrderTime(at) : ""}</time></li>; })}
  </ol>;
}
Steps.propTypes = { order: PropTypes.object, checkout: PropTypes.object, updatedAt: PropTypes.number };

function Items({ order }) {
  const [open, setOpen] = useState(false), items = order?.items || [];
  if (!items.length) return null;
  return <section className="op-items" data-open={open || undefined}>
    <button type="button" aria-expanded={open} aria-controls="op-items" onClick={() => setOpen(!open)}>
      <span className="op-stack">{items.slice(0, 3).map((item, i) => item.imageUrl ? <FastImage key={i} src={absolute(item.imageUrl)} alt="" sizes="44px" /> : <i key={i}><CookingPotIcon weight="duotone" /></i>)}</span>
      <span><strong>{itemsLine(order)}</strong><small>{items.map((item) => item.name || "Item").join(", ")}</small></span><CaretDownIcon weight="bold" aria-hidden="true" />
    </button>
    <div id="op-items" inert={!open}><ul>{items.map((item, i) => <li key={i}><b>{item.quantity} ×</b><span>{item.name || "Item"}</span></li>)}</ul></div>
  </section>;
}
Items.propTypes = { order: PropTypes.object };

function Cancel({ order, onCancelled }) {
  const [asking, setAsking] = useState(false), cache = useQueryClient();
  const refresh = () => { cache.invalidateQueries({ queryKey: ["orders", "my"] }); cache.invalidateQueries({ queryKey: ["wallet"] }); };
  const cancel = useMutation({ mutationFn: () => cancelMyOrder(order.id), onSuccess: () => { setAsking(false); onCancelled(); }, onError: () => setAsking(false), onSettled: refresh });
  return <section className="op-cancel">
    <p><strong>Changed your mind?</strong> You can cancel until the kitchen starts.</p>
    <button type="button" onClick={() => { cancel.reset(); setAsking(true); }}>Cancel order</button>
    {cancel.isError && <FormNotice title="Not cancelled">{parseApiError(cancel.error).message || "Please try again."}</FormNotice>}
    <AlertDialog open={asking} onOpenChange={(next) => { if (!cancel.isPending) setAsking(next); }}>
      <AlertDialogContent className="rounded-[20px]">
        <AlertDialogHeader><AlertDialogTitle>Cancel order {orderCall(order)}?</AlertDialogTitle>
          <AlertDialogDescription>{isPaid(order) ? "Your money will be sent back to you." : "You have not paid yet, so there is nothing to refund."}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={cancel.isPending}>Keep my order</AlertDialogCancel>
          <AlertDialogAction disabled={cancel.isPending} className="bg-red-600 text-white hover:bg-red-700" onClick={(event) => { event.preventDefault(); cancel.mutate(); }}>{cancel.isPending ? "Cancelling…" : "Yes, cancel"}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
Cancel.propTypes = { order: PropTypes.object.isRequired, onCancelled: PropTypes.func.isRequired };

/** The page after checkout. It takes the colour of the order's status and follows the kitchen by itself. */
export default function OrderPlaced({ checkout }) {
  const known = checkout.orderId != null || Boolean(checkout.orderNumber);
  const { order: loaded, updatedAt, waiting, offline } = useOrder(checkout.orderId ?? null);
  const [cancelled, setCancelled] = useState(false), [copied, copy] = useCopy();
  const paper = useRef(null), stage = useRef(null);
  const order = loaded && cancelled ? { ...loaded, status: "CANCELLED" } : loaded;
  const status = statusOf(order, checkout), id = order?.id;
  const { activeLocation, availableLocations } = useFoodCourt();
  const place = availableLocations?.find((item) => String(item.id) === String(order?.locationId)) || (!order || String(activeLocation?.id) === String(order.locationId) ? freshLocation(activeLocation, availableLocations) : null);
  const when = checkout.scheduledLabel || (order?.pickupAt || order?.scheduledAt ? pickupLabel(order.pickupAt || order.scheduledAt) : "");
  const [title, text] = headline(order, checkout, when), pay = paymentLine(order, checkout);
  const number = order?.orderNumber || checkout.orderNumber || "", call = number || order?.id || checkout.orderId ? orderCall({ orderNumber: number, id: order?.id ?? checkout.orderId }) : "";
  const coupons = checkout.awardedCoupons || [], nothing = !known && !order && !waiting;

  // A burst when the page opens and again when the food is ready.
  const good = !nothing && status !== "CANCELLED", party = status === "READY" ? "ready" : "open";
  useEffect(() => {
    if (!good) return undefined;
    const timer = setTimeout(() => { const box = stage.current?.getBoundingClientRect(); if (box) { paper.current?.throwFrom(box.left + box.width * .2, box.top + box.height * .75, 45, 1.25); paper.current?.throwFrom(box.left + box.width * .8, box.top + box.height * .75, 45, 1.25); } }, 350);
    return () => clearTimeout(timer);
  }, [good, party]);
  useEffect(() => { if (status === "READY" && id) { navigator.vibrate?.([70, 50, 130]); markShown(id, "reveal"); } }, [status, id]); // seen here, so the home screen does not announce it again

  const pop = (event) => { const box = stage.current?.getBoundingClientRect(); if (box) paper.current?.throwFrom(event?.clientX || box.left + box.width / 2, event?.clientY || box.top + box.height * .6, 22); };
  if (nothing) return <main className="op-page op-none" data-testid="order-placed"><div><h1>No order here</h1><p>Your orders are all in one place.</p><Link className="op-main" to="/orders">See my orders</Link><Link className="op-second" to="/">Back to menu</Link></div></main>;
  const photos = [...new Set([...(order?.items || [])].sort((a, b) => Boolean(a.packed) - Boolean(b.packed)).map((item) => item.imageUrl).filter(Boolean))];

  return <main className="op-page" data-testid="order-placed" data-status={status}>
    <header ref={stage} className="op-stage" onClick={(event) => { if (good && !event.target.closest("button")) pop(event); }}>
      <i className="op-rays" aria-hidden="true" />
      <div className="op-words" key={title}><h1>{title}</h1><p>{text}</p></div>
      {status === "CANCELLED" ? <span className="op-cross" aria-hidden="true"><XIcon weight="bold" /></span> : <Cloche photos={photos} ready={status === "READY" || status === "COMPLETED"} busy={status === "PREPARING"} onOpen={pop} />}
      <Confetti ref={paper} />
    </header>
    <div className="op-body">
      <article className="op-ticket">
        {call && <div className="op-number"><div><small>Your number</small><strong>{call}</strong></div>
          {number && <button type="button" onClick={() => copy(number)} aria-label={`Copy order number ${number}`}><span>{number.replaceAll("_", " ")}</span><b>{copied === number ? <CheckIcon weight="bold" /> : <CopyIcon weight="bold" />}{copied === number ? "Copied" : "Copy"}</b></button>}</div>}
        {status !== "CANCELLED" && <div className="op-track"><Steps order={order} checkout={checkout} updatedAt={updatedAt} />
          {!["READY", "COMPLETED"].includes(status) && <p className="op-live" data-off={offline || undefined}>{offline ? "No connection. We’ll keep trying." : "Live. This page updates by itself."}</p>}</div>}
      </article>
      <div className="op-cards">
        {place?.name && status !== "CANCELLED" && <section className="op-place"><span className="op-dot"><MapPinIcon weight="fill" /></span><div><small>Collect from</small><strong>{place.name}</strong>{placeOf(place) && <p>{placeOf(place)}</p>}{operatorNameOf(place) && <OperatorBadge name={operatorNameOf(place)} />}</div></section>}
        <section className="op-pay" data-due={pay.due || undefined}><span className="op-dot"><WalletIcon weight="fill" /></span><div><strong>{pay.title}</strong><small>{pay.note}</small></div></section>
        <Items order={order} />
        {coupons.length > 0 && <section className="op-prize"><h2>{coupons.length === 1 ? "You won a coupon!" : `You won ${coupons.length} coupons!`}</h2><p>Use {coupons.length === 1 ? "it" : "them"} on your next order.</p>{coupons.map((code) => <ScratchCode key={code} code={code} copied={copied} onCopy={copy} onWin={pop} />)}</section>}
        {canCancel(order, checkout) && <Cancel order={order} onCancelled={() => { setCancelled(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
      </div>
      <nav className="op-actions" aria-label="Next"><Link className="op-main" to="/orders">{["CANCELLED", "COMPLETED"].includes(status) ? "See my orders" : "Track my order"}</Link><Link className="op-second" to="/">Back to menu</Link></nav>
    </div>
    <p className="sr-only" role="status">{`${title} ${text}`}</p>
  </main>;
}
OrderPlaced.propTypes = { checkout: PropTypes.object.isRequired };
