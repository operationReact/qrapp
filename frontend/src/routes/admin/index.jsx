import { createFileRoute, Link, Navigate, useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, ChevronDown, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import "@/styles/admin-dashboard-premium.css";
import { useSidebar } from "@/components/ui/sidebar";
import { useAuth } from "@/context/AuthContext";
import { LocationSelector } from "@/components/LocationSelector";
import { canUseRootLocationSelector, canUseSectionLocationSelector } from "@/lib/sectionLocation";
import { canViewOperationalDashboard, canAccessAdmin, hasRole, ROLE } from "@/lib/roles";
import DeviceAlerts from "@/components/admin/DeviceAlerts";
import OperatorEarningsPanel from "@/components/admin/dashboard/OperatorEarningsPanel";
import OperatorSettlementPanel from "@/components/admin/dashboard/OperatorSettlementPanel";
import { useAdminDashboard } from "@/context/AdminDashboardContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import {
  dailySalesRangeOptions,
  retailGstOptions,
  salesSummaryOptions,
} from "@/query/options/analytics";
import { inventoryAlertsOptions } from "@/query/options/inventory";
import {
  KpiStrip,
  LiveOperations,
  NeedsAttention,
  RevenueOrdersPanel,
} from "@/components/admin/dashboard/DashboardPanels";

import MoneyPanel from "@/components/admin/dashboard/MoneyPanel";
import { dashboardRange } from "@/lib/dashboardRange";
import { apiClient } from "@/services";
import { useOperatorView } from "@/hooks/useOperatorView";
import { partyBidsWaitingOptions } from "@/query/options/party-orders";
import { menuWaitingOptions } from "@/services/menu-review-service";

export const Route = createFileRoute("/admin/")({ component: AdminDashboardPage });

const RANGE_OPTIONS = [
  { value: "today", label: "Today", days: 0 },
  { value: "yesterday", label: "Yesterday", days: 0 },
  { value: "7d", label: "Last 7 days", days: 6 },
  { value: "30d", label: "Last 30 days", days: 29 },
  { value: "month", label: "This month" },
  { value: "lastMonth", label: "Last month" },
];

const BUSINESS_TIME_ZONE = "Asia/Kolkata";

function businessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getRange(value) {
  const today = businessDate();
  const selected = RANGE_OPTIONS.find((item) => item.value === value) ?? RANGE_OPTIONS[0];
  return { ...selected, ...dashboardRange(selected.value, today, selected.days) };
}

function dateLabel(value) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: BUSINESS_TIME_ZONE,
  });
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", {
    timeZone: BUSINESS_TIME_ZONE,
    hour: "numeric",
    hour12: false,
  }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function DashboardHeader({ rangeKey, onRangeChange, ownerName, notifications }) {
  const { toggleSidebar } = useSidebar();
  const { user } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const showRootLocationSelector = canUseRootLocationSelector(user);
  // Super Admin and Admins see the same food court card; kitchen-only staff see none.
  const showLocationCard = showRootLocationSelector || canUseSectionLocationSelector(user);
  const range = getRange(rangeKey);
  const panelRef = useRef(null);
  const mobilePanelRef = useRef(null);
  const [open, setOpen] = useState(false);
  const storageKey = `admin-notification-read:${activeLocationId ?? "all"}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  });
  const unreadCount = notifications.filter((notification) => !readIds.includes(notification.id)).length;

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (open
        && panelRef.current && mobilePanelRef.current
        && !panelRef.current.contains(event.target)
        && !mobilePanelRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  const markRead = (ids) => {
    setReadIds(ids);
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  };

  return (
    <header className="border-b border-[#E8E2DD] bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto w-full max-w-[1200px] lg:hidden">
        <div className="flex h-14 items-center gap-2 px-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label="Open admin menu"
            className="size-10 shrink-0 rounded-[10px] text-[#171717]"
          >
            <Menu size={20} />
          </Button>
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#171717] text-[11px] font-black tracking-tight text-white">Q</span>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase leading-[14px] tracking-[0.08em] text-[#8A8580]">Operations</p>
              <p className="truncate text-xs font-semibold leading-4 text-[#171717]">Admin Workspace</p>
            </div>
          </div>
          <div ref={mobilePanelRef} className="relative ml-auto">
            <button
              type="button"
              aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="relative grid size-10 place-items-center rounded-[10px] text-[#6B6B6B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2438]/30"
            >
              <Bell size={20} aria-hidden="true" />
              {unreadCount > 0 && <span className="absolute right-0 top-0 grid min-w-4 place-items-center rounded-full bg-[#FF2438] px-1 text-[9px] font-bold leading-4 text-white">{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
            {open && <div className="absolute right-0 top-11 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#E8E2DD] bg-white shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <div className="flex items-center justify-between border-b border-[#EEE9E5] px-4 py-3">
                <p className="text-sm font-bold text-[#171717]">Notifications</p>
                {notifications.length > 0 && <button type="button" className="text-[11px] font-semibold text-[#FF2438]" onClick={() => markRead(notifications.map((notification) => notification.id))}>Mark all read</button>}
              </div>
              {notifications.length === 0 ? <p className="px-4 py-6 text-center text-xs text-[#8A8580]">No live admin alerts need attention.</p> : (
                <div className="divide-y divide-[#EEE9E5]">
                  {notifications.map((notification) => {
                    const unread = !readIds.includes(notification.id);
                    return <Link key={notification.id} to={notification.to} onClick={() => { markRead([...new Set([...readIds, notification.id])]); setOpen(false); }} className="block px-4 py-3 text-xs text-[#171717]">
                      <span className="font-semibold">{notification.title}</span>
                      <span className="mt-0.5 block text-[11px] text-[#6B6B6B]">{unread ? notification.detail : "Viewed"}</span>
                    </Link>;
                  })}
                </div>
              )}
            </div>}
          </div>
        </div>
        <div className="flex h-12 min-w-0 items-center gap-2 px-4 pb-2 pt-1">
          <div className="min-w-0 flex-1">
            {showLocationCard && <LocationSelector dashboard sectionScoped={!showRootLocationSelector} className="w-full max-w-none !min-h-10 !rounded-[10px]" allowAllLocations />}
          </div>
          <label className="sr-only" htmlFor="dashboard-range-mobile">Dashboard date range</label>
          <div className="relative shrink-0">
            <select
              id="dashboard-range-mobile"
              value={rangeKey}
              onChange={(event) => onRangeChange(event.target.value)}
              className="h-10 w-[108px] appearance-none rounded-[10px] border border-[#E8E2DD] bg-white pl-3 pr-7 text-xs font-semibold text-[#171717] outline-none focus-visible:border-[#FF2438] focus-visible:ring-2 focus-visible:ring-[#FF2438]/20"
            >
              {RANGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A8580]" aria-hidden="true" />
          </div>
        </div>
      </div>
      <div className="mx-auto hidden w-full max-w-[1200px] lg:flex flex-col gap-2 px-4 pb-3 pt-2.5 sm:px-6 lg:flex-row lg:items-center lg:gap-6 lg:px-8 lg:py-3">
        <div className="flex min-w-0 items-center justify-between gap-3 lg:contents">
          <Button
            variant="ghost"
            size="icon-lg"
            onClick={toggleSidebar}
            aria-label="Open admin menu"
            className="size-11 rounded-xl text-zinc-600 lg:hidden"
          >
            <Menu size={19} />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2 lg:flex-none">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#171717] text-[11px] font-black tracking-tight text-white">
              Q
            </span>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-[#817A75]">
                Operations
              </p>
              <p className="truncate text-xs font-semibold text-[#171717]">Admin workspace</p>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-3 lg:flex-1">
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-bold leading-7 tracking-tight text-[#171717]">
              Dashboard
            </h1>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-[11px] text-[#8A8580] sm:text-[13px]">
              <CalendarDays size={13} aria-hidden="true" />
              <span className="truncate">{dateLabel(range.to)}</span>
              <span className="hidden text-zinc-300 sm:inline">·</span>
              <span className="hidden truncate sm:inline">
                {greeting()}{ownerName ? `, ${ownerName}` : ""}
              </span>
            </p>
          </div>

          <div className="flex min-w-0 shrink-0 items-center gap-2">
            {showLocationCard && <LocationSelector dashboard header sectionScoped={!showRootLocationSelector} className="max-w-[200px] !min-h-10 !rounded-[10px]" allowAllLocations />}
            <label className="sr-only" htmlFor="dashboard-range">Dashboard date range</label>
            <div className="relative">
              <select
                id="dashboard-range"
                value={rangeKey}
                onChange={(event) => onRangeChange(event.target.value)}
                className="h-10 w-[116px] appearance-none rounded-[10px] border border-[#E8E2DD] bg-white pl-3 pr-8 text-xs font-semibold text-[#171717] outline-none transition-colors hover:bg-[#FAF8F5] focus-visible:border-[#FF2438] focus-visible:ring-2 focus-visible:ring-[#FF2438]/20 sm:w-[132px]"
              >
                {RANGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A8580]"
                aria-hidden="true"
              />
            </div>

            <div ref={panelRef} className="relative">
            <button
              type="button"
              aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="relative grid size-11 place-items-center rounded-[10px] border border-[#E8E2DD] text-[#6B6B6B] transition-colors hover:bg-[#FAF8F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2438]/30"
            >
              <Bell size={17} aria-hidden="true" />
              {unreadCount > 0 && <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-[#FF2438] px-1 text-[9px] font-bold leading-4 text-white">{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
            {open && (
              <div className="absolute right-0 top-11 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
                  <div>
                    <p className="text-sm font-bold text-zinc-950">Notifications</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">Live operational signals</p>
                  </div>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                      onClick={() => markRead(notifications.map((notification) => notification.id))}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Bell className="mx-auto mb-2 size-5 text-zinc-300" aria-hidden="true" />
                    <p className="text-sm font-semibold text-zinc-700">You’re all caught up</p>
                    <p className="mt-1 text-xs text-zinc-400">No live admin alerts need attention.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {notifications.map((notification) => {
                      const unread = !readIds.includes(notification.id);
                      return (
                        <Link
                          key={notification.id}
                          to={notification.to}
                          onClick={() => {
                            markRead([...new Set([...readIds, notification.id])]);
                            setOpen(false);
                          }}
                          className={cn(
                            "block px-4 py-3 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30",
                            unread && "bg-primary/[0.03]",
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? notification.tone : "bg-zinc-300")} />
                            <span className="min-w-0">
                              <span className="flex items-center gap-2 text-xs font-bold text-zinc-800">
                                {notification.title}
                                <span className={cn("text-[9px] font-bold uppercase tracking-wide", unread ? "text-primary" : "text-zinc-400")}>{unread ? "New" : "Viewed"}</span>
                              </span>
                              <span className="mt-0.5 block text-[11px] leading-relaxed text-zinc-500">{notification.detail}</span>
                              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{notification.time}</span>
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function AdminDashboardPage() {
  const { isAdmin, isSuperUser, user } = useAuth();
  const location = useLocation();
  const {
    activeLocationId,
    isLoading: locationLoading,
    setActiveLocation,
  } = useActiveLocation();
  const hasAdminAccess = canAccessAdmin(user);
  const canViewAdmin = canViewOperationalDashboard(user, activeLocationId);
  const {
    dashboard,
    dashboardLoading,
    dashboardUpdatedAt,
    dashboardError,
    refetchDashboard,
  } = useAdminDashboard();
  const queryClient = useQueryClient();
  const [rangeKey, setRangeKey] = useState("today");
  const [metric, setMetric] = useState("revenue");
  const range = useMemo(() => getRange(rangeKey), [rangeKey]);
  const params = useMemo(() => ({ from: range.from, to: range.to }), [range.from, range.to]);
  const previousParams = useMemo(() => ({ from: range.previousFrom, to: range.previousTo }), [range.previousFrom, range.previousTo]);

  const dashboardQueriesEnabled = canViewAdmin && !locationLoading;
  const summaryQuery = useQuery({ ...salesSummaryOptions(params, activeLocationId), enabled: dashboardQueriesEnabled });
  const comparisonQuery = useQuery({ ...salesSummaryOptions(previousParams, activeLocationId), enabled: dashboardQueriesEnabled });
  const retailGstQuery = useQuery({ ...retailGstOptions(params, activeLocationId), enabled: dashboardQueriesEnabled });
  const seesMoney = hasRole(user, ROLE.SUPER_ADMIN);
  const earningsOptions = (period) => ({
    queryKey: ["item-pricing-earnings", "dashboard", activeLocationId ?? null, period],
    queryFn: () => apiClient.get("/api/admin/item-pricing/earnings", { params: { ...period, ...(activeLocationId != null ? { locationId: activeLocationId } : {}) } }).then((r) => r.data),
    enabled: dashboardQueriesEnabled && seesMoney,
    staleTime: 1000 * 60,
  });
  const moneyQuery = useQuery(earningsOptions(params));
  const previousMoneyQuery = useQuery(earningsOptions(previousParams));
  const refetchMoney = moneyQuery.refetch;
  const dailyQuery = useQuery({ ...dailySalesRangeOptions(params, activeLocationId), enabled: dashboardQueriesEnabled });
  const operatorView = useOperatorView(), superAdmin = hasRole(user, ROLE.SUPER_ADMIN);
  const menuWaiting = useQuery({ ...menuWaitingOptions(superAdmin ? null : activeLocationId), enabled: superAdmin || (Boolean(activeLocationId) && hasRole(user, [ROLE.ADMIN, ROLE.MANAGER], activeLocationId)) }).data?.count || 0;
  const partiesWaiting = useQuery({ ...partyBidsWaitingOptions(activeLocationId), enabled: operatorView && activeLocationId != null }).data?.count || 0;
  const inventoryQuery = useQuery({ ...inventoryAlertsOptions(6, activeLocationId), enabled: dashboardQueriesEnabled });
  const { data: summaryData, isLoading: summaryLoading, error: summaryError, refetch: refetchSummary } = summaryQuery;
  const { data: dailyData, refetch: refetchDaily } = dailyQuery;
  const refetchRetailGst = retailGstQuery.refetch;
  const refreshAnalytics = useCallback(async () => {
    await refetchSummary();
    await refetchDaily();
    await refetchRetailGst();
    if (seesMoney) await refetchMoney();
    await queryClient.invalidateQueries({ queryKey: ["extra-income"] });
  }, [refetchSummary, refetchDaily, refetchRetailGst, refetchMoney, seesMoney, queryClient]);

  const lastDashboardUpdateRef = useRef(0);
  useEffect(() => {
    if (!dashboardQueriesEnabled || !dashboardUpdatedAt || lastDashboardUpdateRef.current === 0) {
      lastDashboardUpdateRef.current = dashboardUpdatedAt || 0;
      return;
    }
    if (dashboardUpdatedAt === lastDashboardUpdateRef.current) return;
    lastDashboardUpdateRef.current = dashboardUpdatedAt;

    void refreshAnalytics();
  }, [dashboardUpdatedAt, refreshAnalytics, dashboardQueriesEnabled]);

  const ownerName = user?.info?.name?.split(" ")[0] ?? "";
  const live = dashboard ?? {};
  const summary = summaryData ?? {};
  const summaryWithLive = {
    ...summary,
    pendingOrders: (live.placedOrders ?? 0) + (live.preparingOrders ?? 0),
    preparingOrders: live.preparingOrders ?? 0,
    readyOrders: live.readyOrders ?? 0,
    delayedOrders: live.delayedOrders ?? 0,
  };
  const selectedLabel = rangeKey === "today" ? "Today" : RANGE_OPTIONS.find((item) => item.value === rangeKey)?.label;
  const notifications = useMemo(() => [
    live.delayedOrders > 0 && {
      id: `delayed-orders-${live.delayedOrders}`,
      title: `${live.delayedOrders} delayed order${live.delayedOrders === 1 ? "" : "s"}`,
      detail: "Review the kitchen queue before wait times grow.",
      time: "Live now",
      tone: "bg-red-500",
      to: "/admin/kitchen-queue",
    },
    live.placedOrders > 0 && {
      id: `new-orders-${live.placedOrders}`,
      title: `${live.placedOrders} new order${live.placedOrders === 1 ? "" : "s"} waiting`,
      detail: "Acknowledge incoming orders in the kitchen queue.",
      time: "Live now",
      tone: "bg-amber-500",
      to: "/admin/kitchen-queue",
    },
    (inventoryQuery.data?.totalElements ?? inventoryQuery.data?.content?.length ?? 0) > 0 && {
      id: `inventory-alerts-${inventoryQuery.data?.totalElements ?? inventoryQuery.data?.content?.length}`,
      title: "Inventory needs attention",
      detail: `${inventoryQuery.data?.totalElements ?? inventoryQuery.data?.content?.length} item${(inventoryQuery.data?.totalElements ?? inventoryQuery.data?.content?.length) === 1 ? "" : "s"} running low.`,
      time: "Current stock",
      tone: "bg-orange-500",
      to: "/admin/menu",
    },
    partiesWaiting > 0 && {
      id: `party-bids-${partiesWaiting}`,
      title: `${partiesWaiting} party ${partiesWaiting === 1 ? "order needs" : "orders need"} your answer`,
      detail: "Send your price, or accept the party.",
      time: "Waiting for you",
      tone: "bg-fuchsia-600",
      to: "/admin/party-orders",
    },
    menuWaiting > 0 && {
      id: `menu-prices-${menuWaiting}`,
      title: `${menuWaiting} menu ${menuWaiting === 1 ? "item needs" : "items need"} ${superAdmin ? "your decision" : "your answer"}`,
      detail: superAdmin ? "Food courts sent their cost and profit for approval." : "Bro & Bro asked about the cost or profit.",
      time: "Waiting for you",
      tone: "bg-amber-500",
      to: "/admin/menu-reviews",
    },
  ].filter(Boolean), [menuWaiting, partiesWaiting, superAdmin, inventoryQuery.data, live.delayedOrders, live.placedOrders]);

  if (!hasAdminAccess) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const locationAccess = user?.locationAccess || user?.info?.locationAccess || [];
  if (!canViewAdmin && locationLoading) return <p role="status" className="p-6">Loading your food court…</p>;
  if (!canViewAdmin && locationAccess.length > 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col gap-5 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-xl font-bold text-[#29231e]">Your location access</h1>
          <p className="mt-1 text-sm text-[#746b63]">
            Select a location to use the features assigned to your role there.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {locationAccess.map((access) => (
            <button
              type="button"
              key={access.location?.id}
              onClick={() => setActiveLocation(access.location)}
              className="rounded-xl border border-[#eadfd5] bg-white p-4 shadow-sm"
            >
              <p className="text-left font-semibold text-[#29231e]">
                {access.location?.name || "Assigned location"}
              </p>
              <p className="mt-1 text-left text-xs font-medium uppercase tracking-wide text-[#e51b23]">
                {String(access.role || "CUSTOMER").replaceAll("_", " ")}
              </p>
            </button>
          ))}
        </div>
        <Link
          to="/admin/kitchen-queue"
          className="self-start rounded-lg bg-[#e51b23] px-4 py-2 text-sm font-semibold text-white"
        >
          Okay, go ahead
        </Link>
      </div>
    );
  }

  if (!canViewAdmin) return <Navigate to="/admin/kitchen-queue" replace />;

  return (
    <div className="adp-workspace min-h-screen bg-[#F8F6F3]">
      <DashboardHeader key={activeLocationId ?? "all"} rangeKey={rangeKey} onRangeChange={setRangeKey} ownerName={ownerName} notifications={notifications} />
      <main className="adp-main mx-auto w-full max-w-[1200px]">
        {operatorView && activeLocationId != null && <div className="adp-operator"><OperatorEarningsPanel key={`${activeLocationId}-${rangeKey}`} locationId={activeLocationId} params={params} previousParams={previousParams} periodLabel={selectedLabel} compare={rangeKey !== "today"} /></div>}
        <div className="adp-finance"><KpiStrip moneyShown={seesMoney} operatorView={operatorView} summary={summaryWithLive} comparison={comparisonQuery.data} retailGst={retailGstQuery.data} periodLabel={selectedLabel} loading={summaryLoading || dashboardLoading || retailGstQuery.isLoading} error={summaryError && !summaryData ? summaryError : null} retailError={retailGstQuery.error && !retailGstQuery.data ? retailGstQuery.error : null} onRetry={refreshAnalytics} /></div>

        {seesMoney && <div className="adp-money-row"><MoneyPanel query={moneyQuery} previous={previousMoneyQuery.data} periodLabel={selectedLabel} /></div>}

        <div className="adp-operations">
          <LiveOperations dashboard={live} loading={dashboardLoading} error={dashboardError} onRetry={refetchDashboard} />
        </div>

        <div className="adp-attention">
          <NeedsAttention operatorView={operatorView} dashboard={live} inventoryQuery={inventoryQuery} liveLoading={dashboardLoading} />
        </div>

        {operatorView && activeLocationId != null && <div className="adp-attention grid gap-3"><DeviceAlerts /></div>}
        {activeLocationId != null && hasRole(user, ROLE.ADMIN, activeLocationId) && !hasRole(user, ROLE.SUPER_ADMIN) && <div className="adp-operator-settlements"><OperatorSettlementPanel locationId={activeLocationId} userId={user?.id ?? user?.info?.id}/></div>}

        <div className="adp-revenue">
          <RevenueOrdersPanel
            query={dailyQuery}
            data={dailyData}
            metric={metric}
            setMetric={setMetric}
            rangeLabel={selectedLabel}
          />
        </div>
      </main>
    </div>
  );
}
