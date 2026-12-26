import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeftIcon, ArrowsClockwiseIcon, HouseIcon } from "@phosphor-icons/react";
import BackLink from "@/components/shared/BackLink";
import PreOrderRescheduleDialog from "@/components/PreOrderRescheduleDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { FormNotice } from "@/components/ui/form-notice";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLocation as useFoodCourt } from "@/context/LocationContext";
import { myOrdersOptions } from "@/query/options/orders";
import { activeFirst, byDay, canReorder, FILTERS, inFilter, isActive, newestFirst, orderCall, rupees, STAGES, statusOf } from "@/lib/orderHistory";
import HaveItAgain from "./HaveItAgain";
import OrderSheet from "./OrderSheet";
import { ActiveCard, OnTheWay, PastRow, ReadyBoard, Summary } from "./parts";
import "@/styles/my-orders.css";

const PAGE = 15;
const SHOW = { ACTIVE: "active", COMPLETED: "collected", CANCELLED: "cancelled" };

function Empty({ title, text, children }) {
  return <div className="mo-empty"><strong>{title}</strong><p>{text}</p>{children}</div>;
}

Empty.propTypes = { title: PropTypes.string.isRequired, text: PropTypes.string.isRequired, children: PropTypes.node };

export default function MyOrders() {
  const { user } = useAuth(), navigate = useNavigate();
  const { data, isLoading, isFetching, isError, refetch } = useQuery({ ...myOrdersOptions, enabled: !!user?.token, refetchInterval: 15000 });
  const { cart, getTotal, addItemsToLocationCart } = useCart(), { activeLocationId, setActiveLocation, availableLocations } = useFoodCourt();
  const { show, order: openId } = useSearch({ from: "/orders" }), { state } = useLocation(), router = useRouter(), leaving = useRef(null);
  const filter = Object.keys(SHOW).find((key) => SHOW[key] === show) || "ALL", [stage, setStage] = useState("ALL"), [shown, setShown] = useState(PAGE);
  const [again, setAgain] = useState(null), [moving, setMoving] = useState(null), [asked, setAsked] = useState(false);

  const orders = newestFirst(Array.isArray(data) ? data.filter(Boolean) : []), count = (test) => orders.filter(test).length;
  const active = activeFirst(orders.filter(isActive)), past = orders.filter((order) => !isActive(order));
  const listed = filter === "ACTIVE" ? active.filter((order) => stage === "ALL" || statusOf(order) === stage) : filter === "ALL" ? past : past.filter((order) => inFilter(order, filter));
  const opened = orders.find((order) => order.id === openId);
  const choose = (next, nextStage = "ALL") => { navigate({ to: "/orders", search: SHOW[next] ? { show: SHOW[next] } : {}, replace: true, resetScroll: false }); setStage(nextStage); setShown(PAGE); window.scrollTo(0, 0); };
  // An open order is a step in the history, so the phone's own back button or swipe closes it and stays on this page.
  const open = (id) => { leaving.current = null; navigate({ to: "/orders", search: { ...(show ? { show } : {}), order: id }, state: { overList: true }, resetScroll: false }); };
  const close = () => { if (leaving.current === openId) return; leaving.current = openId; if (state?.overList) router.history.back(); else navigate({ to: "/orders", search: show ? { show } : {}, replace: true, resetScroll: false }); };
  const refresh = async () => { setAsked(true); await refetch(); setAsked(false); };
  const court = again && availableLocations?.find((item) => String(item.id) === String(again.locationId)), moves = court && String(court.id) !== String(activeLocationId);

  const reorder = () => {
    if (!court) { toast.error("This food court isn’t available right now."); return; }
    addItemsToLocationCart(court.id, again.items.filter((item) => item.itemId != null && item.quantity > 0).map((item) => ({ id: item.itemId, name: item.name, imageUrl: item.imageUrl ?? undefined, price: Number(item.price), isVeg: item.isVeg ?? undefined, quantity: item.quantity })));
    if (moves) setActiveLocation(court);
    setAgain(null);
    toast.success(`Added to your ${court.name} cart.`);
    navigate({ to: "/cart" });
  };
  const row = (order, withDay) => <PastRow key={order.id} order={order} withDay={withDay} reorder={canReorder(order)} onOpen={open} onReorder={setAgain} />;
  const more = listed.length > shown && filter !== "ACTIVE" && <button type="button" className="mo-more" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, listed.length - shown)} more</button>;
  const items = cart.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

  return <main className="mo-page" data-testid="customer-orders">
    <header className="mo-top"><div className="mo-head"><BackLink to="/profile" search={{ view: "account" }} className="mo-round" aria-label="Back to account"><ArrowLeftIcon weight="bold" /></BackLink><h1>Your orders</h1>
      <button type="button" className="mo-round" data-spin={(asked && isFetching) || undefined} aria-label="Refresh orders" onClick={refresh}><ArrowsClockwiseIcon weight="bold" /></button>
      <Link to="/" className="mo-round mo-home" aria-label="Home"><HouseIcon weight="fill" /></Link></div>
      {orders.length > 0 && <div className="mo-filters" role="group" aria-label="Filter orders">{FILTERS.map(([key, label]) => <button type="button" key={key} data-filter={key} aria-pressed={filter === key} onClick={() => choose(key)}>{label} <span>{count((order) => inFilter(order, key))}</span></button>)}</div>}</header>
    {isLoading ? <div className="mo-wait" role="status" aria-label="Loading your orders">{[1, 2, 3, 4].map((i) => <span key={i}><i /><i /></span>)}</div>
      : isError && !orders.length ? <FormNotice kind="offline" title="Couldn’t load your orders" action={<button type="button" onClick={refresh}>Try again</button>}>Check your internet connection.</FormNotice>
        : <>
          {filter === "ACTIVE" && active.length > 0 && <div className="mo-stages" role="group" aria-label="Active order status">{STAGES.map(([key, label]) => { const number = key === "ALL" ? active.length : count((order) => statusOf(order) === key); return <button type="button" key={key} data-status={key} data-none={!number || undefined} aria-pressed={stage === key} onClick={() => setStage(key)}>{label} {number}</button>; })}</div>}
          {isError && <p className="mo-stale" role="alert">Couldn’t refresh. These may be a little old.</p>}
          {filter === "ALL" && orders.length > 0 && <div className="mo-all">
            <div className="mo-now">
              {active.some((order) => statusOf(order) === "READY") && <ReadyBoard orders={active.filter((order) => statusOf(order) === "READY")} onOpen={open} onMore={() => choose("ACTIVE", "READY")} />}
              {active.some((order) => statusOf(order) !== "READY") && <OnTheWay orders={active.filter((order) => statusOf(order) !== "READY")} onOpen={open} onMore={() => choose("ACTIVE")} />}
              <HaveItAgain orders={orders} />
            </div>
            {past.length > 0 && <section className="mo-earlier"><h2>Earlier</h2><ul>{past.slice(0, shown).map((order) => row(order, true))}</ul>{more}</section>}
          </div>}
          {filter === "ACTIVE" && <div className="mo-cards">{listed.map((order) => <ActiveCard key={order.id} order={order} onOpen={open} />)}</div>}
          {["COMPLETED", "CANCELLED"].includes(filter) && listed.length > 0 && <div className="mo-days"><Summary orders={listed} cancelled={filter === "CANCELLED"} />{byDay(listed.slice(0, shown)).map(({ day, orders: rows }) => <section key={day}><h2>{day}</h2><ul>{rows.map((order) => row(order, false))}</ul></section>)}{more}</div>}
          {!orders.length ? <Empty title="Nothing here yet" text="Your first order will show up here."><Link to="/" className="mo-main">See the menu</Link></Empty>
            : filter !== "ALL" && !listed.length && <Empty title={filter === "CANCELLED" ? "No cancelled orders" : filter === "COMPLETED" ? "Nothing collected yet" : stage === "ALL" ? "Nothing on the way" : "None right now"} text={filter === "CANCELLED" ? "All your orders went through." : filter === "COMPLETED" ? "Orders show here once you collect them." : stage === "ALL" ? "New orders show here until you collect them." : "Try another status."}>
              <button type="button" onClick={() => choose(filter === "ACTIVE" && stage !== "ALL" ? "ACTIVE" : "ALL")}>{filter === "ACTIVE" && stage !== "ALL" ? "Show all active" : "Show all orders"}</button></Empty>}
        </>}
    {items > 0 && <div className="mo-cart" role="status"><span>{items} {items === 1 ? "item" : "items"}, {rupees(getTotal())}</span><Link to="/cart">Go to cart</Link></div>}

    {opened && <OrderSheet key={opened.id} order={opened} onClose={close} onReorder={(order) => { close(); setAgain(order); }} onReschedule={(order) => { close(); setMoving(order); }} />}
    {moving && <PreOrderRescheduleDialog order={moving} open onOpenChange={(next) => { if (!next) setMoving(null); }} />}
    <AlertDialog open={Boolean(again)} onOpenChange={(next) => { if (!next) setAgain(null); }}>{again && <AlertDialogContent className="rounded-[20px]">
      <AlertDialogHeader><AlertDialogTitle>Order this again?</AlertDialogTitle><AlertDialogDescription>The items from {orderCall(again)} go into your {again.locationName || "food court"} cart.{moves ? ` Your food court changes to ${court.name}.` : ""}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Not now</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); reorder(); }}>Add to cart</AlertDialogAction></AlertDialogFooter></AlertDialogContent>}</AlertDialog>
  </main>;
}
