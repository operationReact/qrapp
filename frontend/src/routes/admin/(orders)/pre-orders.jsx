import ManagePreOrderMenu from "@/components/admin/ManagePreOrderMenu";
import { createFileRoute, Navigate, useLocation } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useCallback } from "react";
import PreOrderCard from "@/components/admin/PreOrderCard";
import PreOrderSettings from "@/components/admin/PreOrderSettings";
import {indiaDate} from "@/components/PreOrderSchedulePicker";
import CreatePreOrderDialog from "@/components/admin/CreatePreOrderDialog";
import {
  adminPreOrdersOptions,
  adminPreOrderDashboardOptions,
} from "@/query/options/orders";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  CalendarCheckIcon,
  MagnifyingGlassIcon,
  ArrowCounterClockwiseIcon,
  PlusIcon,
  ForkKnifeIcon,
  GearSixIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import "@/styles/admin-preorders.css";

export const Route = createFileRoute("/admin/(orders)/pre-orders")({
  component: PreOrdersPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function isOverdue(order) {
  return (
    order.status === "PRE_ORDERED" &&
    order.scheduledAt &&
    new Date(order.scheduledAt.slice(0,19)+"+05:30") < new Date()
  );
}

function getTimeGroup(order) {
  if (["COMPLETED","CANCELLED"].includes(order.status)) return "closed";
  if (!order.scheduledAt) return "upcoming";
  if (isOverdue(order)) return "overdue";
  const date = order.scheduledAt.slice(0,10);
  if (date === indiaDate()) {
    const scheduled = new Date(order.scheduledAt.slice(0,19)+"+05:30");
    return scheduled <= new Date(Date.now()+2*3_600_000) ? "next2h" : "todayLater";
  }
  if (date === indiaDate(1)) return "tomorrow";
  return "upcoming";
}

const TIME_GROUPS = [
  {
    key: "overdue",
    label: "Overdue",
    accent: "text-red-600",
    bg: "bg-red-50 border-red-200",
    dot: "bg-red-500",
  },
  {
    key: "next2h",
    label: "Next 2 Hours",
    accent: "text-amber-700",
    bg: "bg-amber-50 border-amber-200",
    dot: "bg-amber-400",
  },
  {
    key: "todayLater",
    label: "Today Later",
    accent: "text-sky-700",
    bg: "bg-sky-50 border-sky-200",
    dot: "bg-sky-400",
  },
  {
    key: "tomorrow",
    label: "Tomorrow",
    accent: "text-violet-700",
    bg: "bg-violet-50 border-violet-200",
    dot: "bg-violet-500",
  },
  {
    key: "upcoming",
    label: "Upcoming",
    accent: "text-zinc-600",
    bg: "bg-zinc-100 border-zinc-200",
    dot: "bg-zinc-400",
  },
  {key:"closed", label:"Closed orders", accent:"text-zinc-600", bg:"bg-zinc-100 border-zinc-200", dot:"bg-zinc-400"},
];

const FILTER_LIST = [
  { key: "ALL", label: "All" },
  { key: "OVERDUE", label: "Overdue" },
  { key: "PRE_ORDERED", label: "Pending" },
  { key: "ORDER_PLACED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "READY", label: "Ready" },
  { key: "COMPLETED", label: "Completed" },
  { key: "CANCELLED", label: "Cancelled" },
];

// ── Page ──────────────────────────────────────────────────────────────────────

function PreOrdersPage() {
  const qc = useQueryClient();
  const location = useLocation();
  const { isAdmin, isSuperUser } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [menuOpen,setMenuOpen]=useState(false);
  const [pickupDate,setPickupDate]=useState("");
  const [page,setPage]=useState(0);

  const params = useMemo(() => {
    const p = { size: 50, page };
    if(pickupDate){p.scheduledFrom=pickupDate+"T00:00:00";p.scheduledTo=pickupDate+"T23:59:59";}
    if(activeFilter!=="ALL"&&activeFilter!=="OVERDUE")p.status=activeFilter;
    if(activeFilter==="OVERDUE"){p.status="PRE_ORDERED";const now=new Date(Date.now()+330*60000).toISOString().slice(0,19);p.scheduledTo=p.scheduledTo && p.scheduledTo<now?p.scheduledTo:now;}
    if (search.trim()) p.query = search.trim();
    if (activeLocationId != null) p.locationId = activeLocationId;
    return p;
  }, [search, activeLocationId,pickupDate,page,activeFilter]);

  const {
    data: preOrdersPage,
    isLoading,
    isFetching,
    isError,
  } = useQuery({
    ...adminPreOrdersOptions(params),
    refetchInterval: 10000,
    refetchIntervalInBackground: true,
  });

  const { data: dashboard, isLoading: dashLoad, isError: dashError } = useQuery(
    adminPreOrderDashboardOptions(12, activeLocationId),
  );

  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["pre-orders", "admin"] });
  }, [qc]);

  const allOrders = useMemo(
    () => preOrdersPage?.content ?? [],
    [preOrdersPage],
  );

  const dash = dashboard ?? {
    pendingPreOrders: 0,
    todayPreOrders: 0,
    tomorrowPreOrders: 0,
    overduePreOrders: 0,
  };

  // ── Filtered list ──
  const filteredOrders = useMemo(() => {
    if (activeFilter === "OVERDUE") return allOrders.filter(isOverdue);
    if (activeFilter !== "ALL")
      return allOrders.filter((o) => o.status === activeFilter);
    return allOrders;
  }, [allOrders, activeFilter]);

  // ── Time groups (only used in ALL view) ──
  const grouped = useMemo(() => {
    const map = Object.fromEntries(TIME_GROUPS.map((g) => [g.key, []]));
    for (const o of filteredOrders) map[getTimeGroup(o)].push(o);
    for (const key of Object.keys(map)) {
      map[key].sort(
        (a, b) => new Date(a.scheduledAt ?? 0) - new Date(b.scheduledAt ?? 0),
      );
    }
    return map;
  }, [filteredOrders]);

  if (!isAdmin && !isSuperUser) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const STATS = [
    {key:"PRE_ORDERED",label:"Pending",count:dash.pendingPreOrders},
    {key:"TODAY",label:"Today",count:dash.todayPreOrders},
    {key:"TOMORROW",label:"Tomorrow",count:dash.tomorrowPreOrders},
    {key:"OVERDUE",label:"Overdue",count:dash.overduePreOrders},
  ];

  return (
    <div className="bb-ap-page flex flex-col h-full min-h-0">
      <div className="bb-ap-page-tools">
        <div className="bb-ap-action-strip">
          <button disabled={!activeLocationId} onClick={()=>setMenuOpen(true)}><ForkKnifeIcon size={17}/> Menu</button>
          <button disabled={!activeLocationId} onClick={()=>setSettingsOpen(true)}><GearSixIcon size={17}/> Settings</button>
          <button className="bb-ap-primary" disabled={!activeLocationId} onClick={()=>setCreateOpen(true)}><PlusIcon size={17} weight="bold"/> New</button>
          <button className="bb-ap-refresh" aria-label="Refresh orders" onClick={refresh} disabled={isFetching}><ArrowCounterClockwiseIcon size={18} className={cn(isFetching&&"animate-spin")}/></button>
        </div>
        <div className="bb-ap-stat-strip">
          {STATS.map(s=>{
            const date=s.key==="TODAY"?indiaDate():s.key==="TOMORROW"?indiaDate(1):"";
            const active=date?pickupDate===date&&activeFilter==="ALL":activeFilter===s.key;
            return <button key={s.key} aria-pressed={active} onClick={()=>{setPage(0);setPickupDate(active?"":date);setActiveFilter(active||date?"ALL":s.key)}}><strong>{dashLoad||dashError?"—":s.count}</strong><span>{s.label}</span></button>
          })}
        </div>
        <div className="bb-ap-order-search">
          <div className="bb-ap-search"><MagnifyingGlassIcon size={17}/><input aria-label="Search orders" placeholder="Order or phone" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></div>
          <div className="bb-ap-date"><input aria-label="Pickup date" type="date" value={pickupDate} onChange={e=>{setPickupDate(e.target.value);setPage(0)}}/>{pickupDate&&<button aria-label="Clear pickup date" onClick={()=>{setPickupDate("");setPage(0)}}>×</button>}</div>
        </div>
        <div className="bb-ap-scroll-chips" aria-label="Order status">
          {FILTER_LIST.map(f=><button key={f.key} aria-pressed={activeFilter===f.key} onClick={()=>{setActiveFilter(f.key);setPage(0)}}>{f.label}</button>)}
        </div>
      </div>
      {/* ════════════════════════════════════════════════════
          Scrollable content
          ════════════════════════════════════════════════════ */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-4">
        {isError ? <div role="alert" className="p-4 border rounded-xl">Unable to load pre-orders. <Button onClick={refresh}>Retry</Button></div> : isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <Empty className="border border-dashed border-border bg-card py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarCheckIcon weight="duotone" />
              </EmptyMedia>
              <EmptyTitle>
                {activeFilter === "ALL"
                  ? "No pre-orders yet"
                  : "No matching orders"}
              </EmptyTitle>
              <EmptyDescription>
                {activeFilter === "ALL"
                  ? "Schedule a new pre-order to see it here."
                  : "Try a different filter."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : activeFilter !== "ALL" ? (
          // Flat list for filtered views
          <div className="space-y-2">
            {filteredOrders.map((order) => (
              <PreOrderCard key={order.id} order={order} onUpdated={refresh} />
            ))}
          </div>
        ) : (
          // Grouped by time window for ALL view
          <div className="space-y-4">
            {TIME_GROUPS.map((grp) => {
              const orders = grouped[grp.key] ?? [];
              if (!orders.length) return null;
              return (
                <section key={grp.key}>
                  {/* Group header */}
                  <div className="flex items-center gap-2 mb-3">
                    <Badge
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest border",
                        grp.bg,
                        grp.accent,
                      )}
                    >
                      <span
                        className={cn(
                          "size-1.5 rounded-full flex-shrink-0",
                          grp.dot,
                        )}
                      />
                      {grp.label}
                    </Badge>
                    <div className="flex-1 h-px bg-border" />
                    <span className="text-xs text-muted-foreground font-medium tabular-nums">
                      {orders.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {orders.map((order) => (
                      <PreOrderCard
                        key={order.id}
                        order={order}
                        onUpdated={refresh}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {(preOrdersPage?.totalPages??0)>1&&<div className="flex items-center justify-center gap-3 border-t py-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-sm">Page {page+1} of {Math.max(1,preOrdersPage?.totalPages??1)}</span><Button size="sm" variant="outline" disabled={page+1>=(preOrdersPage?.totalPages??1)} onClick={()=>setPage(p=>p+1)}>Next</Button></div>}
      {createOpen&&<CreatePreOrderDialog key={activeLocationId} locationId={activeLocationId} open={createOpen} onOpenChange={setCreateOpen} />}
      {menuOpen&&<ManagePreOrderMenu key={activeLocationId} locationId={activeLocationId} open={menuOpen} onOpenChange={setMenuOpen}/>}
      {settingsOpen&&<PreOrderSettings key={activeLocationId} locationId={activeLocationId} open={settingsOpen} onOpenChange={setSettingsOpen}/> }
    </div>
  );
}
