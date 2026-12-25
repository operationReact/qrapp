import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MagnifyingGlassIcon, ReceiptIcon, XIcon } from "@phosphor-icons/react";
import { adminOrdersOptions } from "@/query/options/orders";
import { useAuth } from "@/context/AuthContext";
import { canAccessAdmin } from "@/lib/roles";
import { isOrderPaid } from "@/lib/utils";
import { indiaDate } from "@/components/PreOrderSchedulePicker";
import { orderCall } from "@/lib/liveOrder";
import { amountOf, byDay, dayOf, pickupTime } from "@/lib/kitchenQueue";

const DAYS = [["today", "Today", 0, 0], ["yesterday", "Yesterday", -1, -1], ["week", "7 days", -6, 0], ["all", "All time"]];
const PAID = [["ALL", "All"], ["PAID", "Paid"], ["UNPAID", "Unpaid"]];
const worth = (order) => Number(String(amountOf(order)).replace(/,/g, "")) || 0;

function Row({ order, onOpen }) {
  const items = (order.items || []).map((item) => `${item.quantity}× ${item.name || "Item"}`).join(", ") || `${order.totalItems || 0} ${order.totalItems === 1 ? "item" : "items"}`;
  return <button type="button" className="kc-row" data-tone={order.preOrder ? "BOOKED" : "DONE"} onClick={() => onOpen(order.id)} aria-label={`Order ${orderCall(order)}, ${order.userName || "Guest"}, ₹${amountOf(order)}`}>
    <strong title={order.orderNumber}>{orderCall(order)}</strong>
    <span><b>{order.userName || order.phone || "Guest"}</b><small>{order.preOrder ? "Pre-order · " : ""}{items}</small></span>
    <div><b>₹{amountOf(order)}</b><time dateTime={order.completedAt}>{pickupTime(order.completedAt)}</time>{!isOrderPaid(order) && <em>Unpaid</em>}</div>
  </button>;
}
Row.propTypes = { order: PropTypes.object, onOpen: PropTypes.func };

/** Finished orders as a ledger: one line each, with the day's count and takings on top. */
export function CompletedOrdersView({ activeLocationId, onExpandOrder }) {
  const { user, isAdmin, isSuperUser } = useAuth();
  const [words, setWords] = useState(""), [query, setQuery] = useState("");
  const [when, setWhen] = useState("today"), [paid, setPaid] = useState("ALL"), [page, setPage] = useState(0);
  useEffect(() => { const timer = setTimeout(() => { setQuery(words.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [words]);
  const [, , from, to] = DAYS.find(([key]) => key === when);
  const { data, isLoading, isError, refetch } = useQuery({
    ...adminOrdersOptions({ page, size: 20, status: "COMPLETED", paymentStatus: paid === "ALL" ? undefined : paid, query: query || undefined, locationId: activeLocationId, from: from == null ? undefined : indiaDate(from), to: to == null ? undefined : indiaDate(to) }),
    enabled: !!activeLocationId,
  });
  if (!canAccessAdmin(user) && !isAdmin && !isSuperUser) return null;
  const orders = data?.content || [], pages = data?.totalPages || 1, count = data?.totalElements ?? orders.length;
  // The total is only known when every order is on this page.
  const whole = pages === 1 && count === orders.length, filtered = query || paid !== "ALL" || when !== "today";
  const clear = () => { setWords(""); setQuery(""); setPaid("ALL"); setWhen("today"); setPage(0); };
  const today = indiaDate(), yesterday = indiaDate(-1);
  const heading = (day) => { if (day === today) return "Today"; if (day === yesterday) return "Yesterday"; if (!day) return "Earlier"; const d = dayOf(day); return `${d.weekday}, ${d.day} ${d.month}`; };

  return <section className="kp kc" aria-label="Completed orders" data-testid="kitchen-completed">
    <div className="kc-find">
      <label><MagnifyingGlassIcon size={19} aria-hidden="true" /><input type="text" inputMode="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Order number, name or phone" aria-label="Search completed orders" />
        {words && <button type="button" aria-label="Clear search" onClick={() => setWords("")}><XIcon size={18} aria-hidden="true" /></button>}</label>
      <div className="kc-days" role="group" aria-label="Completed when">{DAYS.map(([key, label]) => <button key={key} type="button" aria-pressed={when === key} onClick={() => { setWhen(key); setPage(0); }}>{label}</button>)}</div>
    </div>
    <div className="kc-sum">
      <div aria-live="polite">{isLoading || isError || !activeLocationId ? <strong>—</strong> : whole ? <><strong>₹{orders.reduce((sum, order) => sum + worth(order), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong><small>{count} {count === 1 ? "order" : "orders"} completed</small></> : <><strong>{count.toLocaleString("en-IN")}</strong><small>orders completed</small></>}</div>
      <div className="kc-pay" style={{ flex: "none" }} role="group" aria-label="Payment">{PAID.map(([key, label]) => <button key={key} type="button" aria-pressed={paid === key} onClick={() => { setPaid(key); setPage(0); }}>{label}</button>)}</div>
    </div>
    {isError ? <div className="kp-none" role="alert"><h2>Couldn’t load completed orders</h2><button type="button" onClick={() => refetch()}>Try again</button></div>
      : isLoading ? <div className="kc-list" role="status" aria-label="Loading completed orders">{[1, 2, 3].map((i) => <div key={i} className="kp-ghost" style={{ height: 74 }} />)}</div>
        : !orders.length ? <div className="kp-none"><ReceiptIcon size={54} weight="duotone" aria-hidden="true" /><h2>{filtered ? "No orders match" : "Nothing completed yet today"}</h2>{filtered ? <button type="button" onClick={clear}>Clear filters</button> : <p>Orders show up here once they are handed over.</p>}</div>
          : byDay(orders).map((group) => <div key={group.day}>{(when === "week" || when === "all") && <h2>{heading(group.day)}</h2>}<div className="kc-list">{group.orders.map((order) => <Row key={order.id} order={order} onOpen={onExpandOrder} />)}</div></div>)}
    {pages > 1 && <div className="kc-pages"><button type="button" className="kq-quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>{page + 1} of {pages}</span><button type="button" className="kq-quiet" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
  </section>;
}
CompletedOrdersView.propTypes = { activeLocationId: PropTypes.any, onExpandOrder: PropTypes.func };
