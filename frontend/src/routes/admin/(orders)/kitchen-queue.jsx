import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { LocationSelector } from "@/components/LocationSelector";
import { liveOrdersAdminOptions } from "@/query/options/orders";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { canAccessAdmin } from "@/lib/roles";
import { byStage, FILTERS, filtersFor, isLate } from "@/lib/kitchenQueue";
import { KitchenQueueOrderDetailPanel } from "@/components/admin/kitchen-queue/OrderDetailPanel";
import KitchenCard from "@/components/admin/kitchen-queue/KitchenCard";
import ScheduledPreOrders from "@/components/admin/kitchen-queue/ScheduledPreOrders";
import { CompletedOrdersView } from "@/components/admin/kitchen-queue/CompletedOrdersView";
import "@/styles/kitchen-queue.css";

export const Route = createFileRoute("/admin/(orders)/kitchen-queue")({ component: KitchenQueuePage });

const TABS = [["active", "Active"], ["scheduled", "Pre-orders"], ["completed", "Completed"]];

function KitchenQueuePage() {
  const { user, isAdmin, isSuperUser } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const [tab, setTab] = useState("active");
  const [filter, setFilter] = useState("ALL");
  const [openId, setOpenId] = useState(null);
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    ...liveOrdersAdminOptions(50, activeLocationId),
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });
  const orders = useMemo(() => (data || []).filter((order) => !order.preOrder), [data]);
  if (!canAccessAdmin(user) && !isAdmin && !isSuperUser) return <Navigate to="/login" replace />;

  const late = orders.filter(isLate).length;
  const chosen = FILTERS.find(({ key }) => key === filter);
  const shown = orders.filter(chosen.test);

  return <div className="kq-root kq-page">
    <header className="kq-head">
      <div className="kq-where">
        <LocationSelector header slim className="kq-place" />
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

    <main className="kq-list">
      {tab === "scheduled" ? <ScheduledPreOrders locationId={activeLocationId} />
        : tab === "completed" ? <CompletedOrdersView activeLocationId={activeLocationId} onExpandOrder={setOpenId} />
          : <>
            {isError && <div className="kq-problem" role="alert">
              <WarningCircleIcon size={20} weight="fill" aria-hidden="true" />
              <p><b>{orders.length ? "Lost connection" : "Couldn’t load the orders"}</b>{orders.length ? "These are the last orders we received." : "Check the internet and try again."}</p>
              <button type="button" onClick={() => refetch()}>Try again</button>
            </div>}
            <p className="sr-only" role="status">{orders.length} active, {late} late</p>
            {filtersFor(orders, filter).length > 0 && <nav className="kq-filters" aria-label="Filter orders">
              {filtersFor(orders, filter).map(({ key, label, count }) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}<b>{count}</b></button>)}
            </nav>}
            {isLoading ? <div className="kq-grid" role="status" aria-label="Loading orders">{[0, 1, 2].map((i) => <div key={i} className="kq-ghost" />)}</div>
              : shown.length ? byStage(shown).map((group) => <section key={group.stage} className="kq-stage" aria-label={`${group.label} orders`}>
                <h2>{group.label}<span>{group.orders.length}</span></h2>
                <div className="kq-grid">{group.orders.map((order) => <KitchenCard key={order.id} order={order} locationId={activeLocationId} onOpen={setOpenId} />)}</div>
              </section>)
                : !isError && <div className="kq-clear">
                  <CheckCircleIcon size={44} weight="duotone" aria-hidden="true" />
                  <h2>{filter === "ALL" ? "Kitchen is clear" : `No ${chosen.label.toLowerCase()} orders`}</h2>
                  <p>{filter === "ALL" ? "New orders show up here by themselves." : "Other orders are still in the queue."}</p>
                  {filter !== "ALL" && <button type="button" className="kq-quiet" onClick={() => setFilter("ALL")}>Show all orders</button>}
                </div>}
          </>}
    </main>
    <KitchenQueueOrderDetailPanel orderId={openId} isOpen={Boolean(openId)} onOpenChange={(open) => { if (!open) setOpenId(null); }} locationId={activeLocationId} />
  </div>;
}
