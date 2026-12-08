import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import PartyOrderCard from "@/components/admin/PartyOrderCard";
import { partyOrdersOptions } from "@/query/options/party-orders";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfettiIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";

export const Route = createFileRoute("/admin/(orders)/party-orders")({
  component: PartyOrdersPage,
});

const STATUS_FILTERS = [
  { label: "All", value: null },
  { label: "New", value: "NEW" },
  { label: "Under Review", value: "UNDER_REVIEW" },
  { label: "Awaiting Estimate", value: "PENDING_ESTIMATE" },
  { label: "Estimate Sent", value: "ESTIMATE_SENT" },
  { label: "Advance Pending", value: "ADVANCE_PENDING" },
  { label: "Confirmed", value: "CONFIRMED" },
  { label: "Expired", value: "ESTIMATE_EXPIRED" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Cancelled", value: "CANCELLED" },
];

function PartyOrdersPage() {
  const queryClient = useQueryClient();
  const { data: orders = [], isLoading: loading } =
    useQuery(partyOrdersOptions);
  const [search, setSearch] = useState("");
  const [activeStatus, setActiveStatus] = useState(null);

  const filtered = useMemo(() => {
    let result = orders;
    if (activeStatus) result = result.filter((o) => o.status === activeStatus);
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (o) =>
          String(o.id).includes(q.replace(/^#/, "")) ||
          o.userName?.toLowerCase().includes(q) ||
          o.userPhone?.toLowerCase().includes(q) ||
          o.venue?.toLowerCase().includes(q) ||
          o.eventType?.toLowerCase().includes(q) ||
          o.menuItems?.some((m) => m.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [orders, search, activeStatus]);

  const countFor = (status) =>
    status ? orders.filter((o) => o.status === status).length : orders.length;

  return (
    <>
      {/* ── Page Header ───────────────────────────────────────────────── */}
      <div className="admin-control-center min-h-screen bg-[var(--cc-page)] pb-10 text-[var(--cc-text)]">
      <div className="mx-auto max-w-[1200px] px-4 pt-3 pb-3 md:px-6">
        <h1 className="sr-only">
          Party Orders
        </h1>
        <p className="mt-1.5 text-[13px] text-[var(--cc-secondary-text)]">
          Manage catering requests and estimates.
        </p>
      </div>

      <div className="mx-auto max-w-[1200px] space-y-3 px-4 pb-6 md:px-6">
        {/* ── Search ──────────────────────────────────────────────────── */}
        <InputGroup className="h-11 w-full max-w-sm rounded-[10px] border-[var(--cc-border)] bg-white">
          <InputGroupAddon>
            <MagnifyingGlassIcon weight="bold" />
          </InputGroupAddon>
          <InputGroupInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, event or order"
          />
        </InputGroup>

        <div className="grid grid-cols-3 gap-2" aria-label="Quick order filters">
          {[["New requests","NEW"],["Estimates sent","ESTIMATE_SENT"],["Confirmed","CONFIRMED"]].map(([label,status])=><button type="button" key={status} onClick={()=>setActiveStatus(activeStatus===status?null:status)} aria-pressed={activeStatus===status} className={`min-w-0 rounded-xl border p-2 text-left ${activeStatus===status?"border-primary bg-primary/5":"border-[var(--cc-border)] bg-white"}`}><span className="block text-[11px] text-muted-foreground">{label}</span><strong className="block text-xl tabular-nums">{countFor(status)}</strong></button>)}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="party-order-status" className="shrink-0 text-xs font-medium">Status</label>
          <select id="party-order-status" value={activeStatus??""} onChange={e=>setActiveStatus(e.target.value||null)} className="min-w-0 flex-1 rounded-lg border border-input bg-background p-2 text-sm min-h-10">
            {STATUS_FILTERS.map(({label,value})=><option key={label} value={value??""}>{label} ({countFor(value)})</option>)}
          </select>
        </div>
        <div>
            {/* ── Grid ────────────────────────────────────────────────────── */}
            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-64 rounded-xl" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ConfettiIcon weight="duotone" />
                  </EmptyMedia>
                  <EmptyTitle>No party orders</EmptyTitle>
                  <EmptyDescription>
                    {orders.length === 0
                      ? "No party orders created seeking estimates"
                      : "No orders match your filters."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map((order) => (
                  <PartyOrderCard
                    key={order.id}
                    order={order}
                    onEstimateSubmitted={() =>
                      queryClient.invalidateQueries({
                        queryKey: ["party-orders"],
                      })
                    }
                  />
                ))}
              </div>
            )}
        </div>
      </div>
      </div>
    </>
  );
}
