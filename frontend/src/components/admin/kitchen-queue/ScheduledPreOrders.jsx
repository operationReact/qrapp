import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheckIcon, CalendarDotsIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getKitchenPreOrders, updateOrderStatusAdmin } from "@/services/order-service";
import { indiaDate } from "@/components/PreOrderSchedulePicker";
import { orderCall } from "@/lib/liveOrder";
import { isOrderPaid } from "@/lib/utils";
import { dayOf, pickupTime, PRE_STAGES, prepList } from "@/lib/kitchenQueue";
import KitchenItems, { Photo } from "./KitchenItems";
import KitchenAction from "./KitchenAction";

function PreOrder({ order, stage, locationId, early, mutation }) {
  return <article className="kp-card" data-tone={stage.tone}>
    <header><time dateTime={order.scheduledAt}><small>Pickup</small>{pickupTime(order.scheduledAt)}</time><span>{stage.label}</span></header>
    <div className="kp-who"><strong title={order.orderNumber}>{orderCall(order)}</strong><p>{order.userName || order.phone || "Customer"}</p><span className="kp-paid" data-paid={isOrderPaid(order) || undefined}>{isOrderPaid(order) ? "Paid" : "Pay at pickup"}</span></div>
    <KitchenItems order={order} locationId={locationId} />
    {order.adminNote && <p className="kp-note">{order.adminNote}</p>}
    {stage.next && <div className="kp-do">{order.status === "READY" ? <KitchenAction order={order} locationId={locationId} />
      : <button type="button" className="kq-go" disabled={mutation.isPending || (early && order.status === "ORDER_PLACED")} onClick={() => mutation.mutate({ id: order.id, status: stage.next })}>{stage.action}</button>}
      {early && order.status === "ORDER_PLACED" && <p>You can start on the pickup day.</p>}</div>}
  </article>;
}
PreOrder.propTypes = { order: PropTypes.object, stage: PropTypes.object, locationId: PropTypes.any, early: PropTypes.bool, mutation: PropTypes.object };

/** Confirmed pre-orders for one pickup day: what to cook in total, then every order by its pickup time. */
export default function ScheduledPreOrders({ locationId }) {
  const today = indiaDate(), week = Array.from({ length: 7 }, (_, i) => indiaDate(i));
  const [date, setDate] = useState(today), [only, setOnly] = useState(null);
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["pre-orders", "kitchen", locationId, date], queryFn: () => getKitchenPreOrders(locationId, date), enabled: !!locationId && !!date, refetchInterval: 10000, refetchIntervalInBackground: true });
  const mutation = useMutation({
    mutationFn: ({ id, status }) => updateOrderStatusAdmin(id, { status }, locationId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["pre-orders"] }); queryClient.invalidateQueries({ queryKey: ["orders"] }); toast.success("Pre-order updated"); },
    onError: (error) => toast.error(error?.response?.data?.message || "Could not update the pre-order"),
  });
  const orders = (Array.isArray(data) ? data : []).filter((order) => PRE_STAGES[order.status]), make = prepList(orders), plates = make.reduce((sum, dish) => sum + dish.count, 0);
  const pick = (day) => { if (day) { setDate(day); setOnly(null); } };
  const order = Object.keys(PRE_STAGES), byTime = (a, b) => (a.status === "COMPLETED") - (b.status === "COMPLETED") || String(a.scheduledAt || "").localeCompare(String(b.scheduledAt || "")) || order.indexOf(a.status) - order.indexOf(b.status);
  const shown = orders.filter((item) => !only || item.status === only).sort(byTime), other = !week.includes(date) && dayOf(date);

  return <section className="kp" aria-label="Pre-orders" data-testid="kitchen-pre-orders">
    <div className="kp-days" role="group" aria-label="Pickup day">
      {week.map((day, i) => { const words = dayOf(day); return <button key={day} type="button" data-on={date === day || undefined} aria-pressed={date === day} aria-label={`${words.weekday} ${words.day} ${words.month}`} onClick={() => pick(day)}>{i === 0 ? "Today" : i === 1 ? "Tomorrow" : words.weekday}<b>{words.day}</b></button>; })}
      <label data-on={other ? true : undefined}>{other ? other.month : "Other"}{other ? <b>{other.day}</b> : <CalendarDotsIcon size={22} aria-hidden="true" />}<input type="date" value={date} onChange={(event) => pick(event.target.value)} onClick={(event) => { try { event.currentTarget.showPicker(); } catch { /* the field opens by itself */ } }} aria-label="Another pickup day" /></label>
    </div>
    {!locationId ? <div className="kp-none"><h2>Choose a food court first</h2></div>
      : isLoading ? <div className="kp-list" role="status" aria-label="Loading pre-orders"><div className="kp-ghost" /><div className="kp-ghost" /></div>
        : isError ? <div className="kp-none" role="alert"><h2>Couldn’t load the pre-orders</h2><button type="button" onClick={() => refetch()}>Try again</button></div>
          : !orders.length ? <div className="kp-none"><CalendarCheckIcon size={54} weight="duotone" aria-hidden="true" /><h2>No pre-orders {date === today ? "today" : date === week[1] ? "tomorrow" : "for this day"}</h2><p>Confirmed pre-orders show up here by pickup time.</p></div>
            : <>
              {make.length > 0 && <div className="kp-make"><h2>To cook<small>{plates} {plates === 1 ? "plate" : "plates"}</small></h2><ul>{make.map((dish) => <li key={dish.name}><Photo item={dish.item} /><b>{dish.count}×</b>{dish.name}</li>)}</ul></div>}
              <div className="kp-stages" role="group" aria-label="Status">{Object.entries(PRE_STAGES).map(([status, stage]) => <button key={status} type="button" data-tone={stage.tone} aria-pressed={only === status} onClick={() => setOnly(only === status ? null : status)}><b>{orders.filter((item) => item.status === status).length}</b><span>{stage.label}</span></button>)}</div>
              {shown.length ? <div className="kp-list">{shown.map((item) => <PreOrder key={item.id} order={item} stage={PRE_STAGES[item.status]} locationId={locationId} early={date > today} mutation={mutation} />)}</div>
                : <div className="kp-none"><h2>None {PRE_STAGES[only].label.toLowerCase()}</h2><button type="button" onClick={() => setOnly(null)}>Show all</button></div>}
            </>}
  </section>;
}
ScheduledPreOrders.propTypes = { locationId: PropTypes.any };
