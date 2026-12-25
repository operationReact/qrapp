import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, CheckCircleIcon, ForkKnifeIcon, RowsIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { LocationSelector } from "@/components/LocationSelector";
import { liveOrdersAdminOptions } from "@/query/options/orders";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { canAccessAdmin } from "@/lib/roles";
import { isLate, shelvesOf, stageOf } from "@/lib/kitchenQueue";
import { KitchenQueueOrderDetailPanel } from "@/components/admin/kitchen-queue/OrderDetailPanel";
import ShelfCard from "@/components/admin/kitchen-queue/ShelfCard";
import DishView from "@/components/admin/kitchen-queue/DishView";
import ScheduledPreOrders from "@/components/admin/kitchen-queue/ScheduledPreOrders";
import { CompletedOrdersView } from "@/components/admin/kitchen-queue/CompletedOrdersView";
import "@/styles/kitchen-queue.css";

export const Route = createFileRoute("/admin/(orders)/kitchen-queue")({ component: KitchenQueuePage });

const TABS = [["active", "Active"], ["scheduled", "Pre-orders"], ["completed", "Completed"]];
const EMPTY = { NEW: "No new orders", COOKING: "Nothing on the stove", READY: "Nothing waiting to be collected" };
// The headings stay in sight; tapping one brings its shelf up.
const show = (section) => section.lastElementChild.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
const savedView = () => { try { return localStorage.getItem("kitchen-view") === "dishes"; } catch { return false; } };

function KitchenQueuePage() {
  const { user, isAdmin, isSuperUser } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const [tab, setTab] = useState("active");
  const [byDish, setByDish] = useState(savedView);
  const [openId, setOpenId] = useState(null);
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    ...liveOrdersAdminOptions(50, activeLocationId),
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });
  const orders = useMemo(() => (data || []).filter((order) => !order.preOrder && stageOf(order)), [data]);
  if (!canAccessAdmin(user) && !isAdmin && !isSuperUser) return <Navigate to="/login" replace />;

  const late = orders.filter(isLate).length;
  const shelves = shelvesOf(orders), alone = shelves.filter((shelf) => shelf.orders.length).length === 1;
  const flip = () => {
    setByDish(!byDish);
    try { localStorage.setItem("kitchen-view", byDish ? "orders" : "dishes"); } catch { /* the choice just isn't remembered */ }
  };

  return <div className="kq-root kq-page">
    <header className="kq-head">
      <div className="kq-where">
        <LocationSelector header slim className="kq-place" />
        {tab === "active" && <button type="button" className="kq-view" onClick={flip}>
          {byDish ? <RowsIcon size={19} weight="bold" aria-hidden="true" /> : <ForkKnifeIcon size={19} weight="bold" aria-hidden="true" />}{byDish ? "By order" : "By dish"}
        </button>}
        <button type="button" className="kq-refresh" data-error={isError || undefined} onClick={() => refetch()} disabled={isFetching} aria-label="Refresh orders">
          <ArrowsClockwiseIcon size={20} weight="bold" className={isFetching ? "animate-spin" : undefined} aria-hidden="true" />
        </button>
      </div>
      <div className="kq-tabs" role="group" aria-label="Orders to show">
        {TABS.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
          {label}{key === "active" && orders.length > 0 && <b>{orders.length}</b>}
        </button>)}
      </div>
    </header>

    <main key={`${tab}${byDish}`} className="kq-list" data-flush={tab === "active" || undefined}>
      {tab === "scheduled" ? <ScheduledPreOrders locationId={activeLocationId} />
        : tab === "completed" ? <CompletedOrdersView activeLocationId={activeLocationId} onExpandOrder={setOpenId} />
          : <>
            {isError && <div className="kq-problem" role="alert">
              <WarningCircleIcon size={20} weight="fill" aria-hidden="true" />
              <p><b>{orders.length ? "Lost connection" : "Couldn’t load the orders"}</b>{orders.length ? "These are the last orders we received." : "Check the internet and try again."}</p>
              <button type="button" onClick={() => refetch()}>Try again</button>
            </div>}
            <p className="sr-only" role="status">{orders.length} active, {late} late</p>
            {isLoading ? <div className="ks" role="status" aria-label="Loading orders">{shelves.map(({ stage }) => <section key={stage} data-tone={stage}><div className="ks-row"><div className="ks-ghost" /><div className="ks-ghost" /></div></section>)}</div>
              : !orders.length ? !isError && <div className="kq-clear">
                <CheckCircleIcon size={64} weight="fill" aria-hidden="true" />
                <h2>Kitchen is clear</h2>
                <p>New orders show up here by themselves.</p>
              </div>
                : byDish ? <DishView orders={orders} locationId={activeLocationId} onOpen={setOpenId} />
                  : <div className="ks">{shelves.map((shelf) => <section key={shelf.stage} data-tone={shelf.stage} data-empty={!shelf.orders.length || undefined} aria-label={`${shelf.label} orders`}>
                    <h2><button type="button" onClick={(event) => show(event.currentTarget.closest("section"))}>{shelf.label}{shelf.orders.some(isLate) && <em>{shelf.orders.filter(isLate).length} late</em>}<b>{shelf.orders.length}</b></button></h2>
                    {shelf.orders.length ? <div className="ks-row" data-wrap={alone || undefined}>{shelf.orders.map((order) => <ShelfCard key={order.id} order={order} locationId={activeLocationId} onOpen={setOpenId} />)}</div>
                      : <p>{EMPTY[shelf.stage]}</p>}
                  </section>)}</div>}
          </>}
    </main>
    <KitchenQueueOrderDetailPanel orderId={openId} isOpen={Boolean(openId)} onOpenChange={(open) => { if (!open) setOpenId(null); }} locationId={activeLocationId} />
  </div>;
}
