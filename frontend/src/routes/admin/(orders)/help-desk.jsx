import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChatsCircleIcon, MagnifyingGlassIcon, PhoneIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { getHelpDeskQueue, getHelpDeskTicket, replyToHelpDeskTicket, updateHelpDeskTicketStatus } from "@/services/support-service";
import { STAFF_STATUS_CHOICES, TICKET_STATUS, TICKET_TYPES, categoryLabel, formatTicketTime, statusLabel } from "@/lib/supportTopics";
import "@/styles/help-centre.css";

export const Route = createFileRoute("/admin/(orders)/help-desk")({
  component: HelpDeskPage,
});

const PAGE_SIZE = 30;
const TYPE_TABS = [["", "All"], ["COMPLAINT", "Complaints"], ["SUPPORT", "Support"]];
const STATUS_FILTERS = [
  ["ACTIVE", "Needs attention"], ["OPEN", "Open"], ["IN_PROGRESS", "In progress"],
  ["WAITING_ON_CUSTOMER", "Waiting on customer"], ["DONE", "Resolved & closed"], ["", "Everything"],
];

function errorMessage(error, fallback) {
  const data = error?.response?.data;
  return (typeof data === "string" && data) || data?.message || data?.error || fallback;
}

function HelpDeskPage() {
  const { activeLocationId } = useActiveLocation();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [scopeKey, setScopeKey] = useState(activeLocationId);
  if (scopeKey !== activeLocationId) { setScopeKey(activeLocationId); setPage(0); }

  useEffect(() => {
    const t = setTimeout(() => { setQuery(searchText.trim()); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const params = useMemo(() => ({
    locationId: activeLocationId || undefined,
    type: type || undefined,
    status: status || undefined,
    q: query || undefined,
    page, size: PAGE_SIZE,
  }), [activeLocationId, type, status, query, page]);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["help-desk", "queue", params],
    queryFn: () => getHelpDeskQueue(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const items = data?.items || [];
  const counts = data?.counts || {};

  return (
    <div className="admin-control-center min-h-screen bg-[var(--cc-page)] pb-10 text-[var(--cc-text)]">
      <div className="mx-auto max-w-[1200px] px-4 pt-3 pb-3 md:px-6">
        <h1 className="sr-only">Help Desk</h1>
        <p className="mt-1.5 text-[13px] text-[var(--cc-secondary-text)]">Customer complaints and support requests. Reply here and the customer sees it in their Help Centre.</p>
      </div>

      <div className="mx-auto max-w-[1200px] space-y-3 px-4 pb-6 md:px-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Help desk counts">
          {[
            ["Open", counts.OPEN, "OPEN"],
            ["In progress", counts.IN_PROGRESS, "IN_PROGRESS"],
            ["Waiting on customer", counts.WAITING_ON_CUSTOMER, "WAITING_ON_CUSTOMER"],
            ["Active complaints", counts.ACTIVE_COMPLAINTS, "ACTIVE", "COMPLAINT"],
          ].map(([label, n, s, t]) => {
            const pressed = status === s && (t ? type === t : true) && (t || s !== "ACTIVE");
            return (
              <button key={label} type="button" aria-pressed={pressed}
                onClick={() => { setStatus(pressed ? "ACTIVE" : s); if (t) setType(pressed ? "" : t); setPage(0); }}
                className={`min-w-0 rounded-xl border p-2.5 text-left ${pressed ? "border-primary bg-primary/5" : "border-[var(--cc-border)] bg-white"}`}>
                <span className="block truncate text-[11px] text-muted-foreground">{label}</span>
                <strong className="block text-xl tabular-nums">{n ?? "–"}</strong>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Request type" className="flex rounded-xl border border-[var(--cc-border)] bg-white p-1">
            {TYPE_TABS.map(([id, label]) => (
              <button key={id || "all"} role="tab" type="button" aria-selected={type === id}
                onClick={() => { setType(id); setPage(0); }}
                className={`min-h-9 rounded-lg px-3 text-[13px] font-semibold ${type === id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
          <label htmlFor="help-desk-status" className="sr-only">Status</label>
          <select id="help-desk-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--cc-border)] bg-white px-3 text-sm sm:flex-none">
            {STATUS_FILTERS.map(([id, label]) => <option key={id || "all"} value={id}>{label}</option>)}
          </select>
          <InputGroup className="h-11 w-full basis-full rounded-[10px] border-[var(--cc-border)] bg-white sm:basis-auto sm:flex-1 sm:max-w-sm">
            <InputGroupAddon><MagnifyingGlassIcon weight="bold" /></InputGroupAddon>
            <InputGroupInput value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Search name, phone, subject or HD-number" aria-label="Search requests" />
          </InputGroup>
        </div>

        {isLoading ? (
          <div className="grid gap-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
        ) : isError ? (
          <div role="alert" className="rounded-xl border bg-white p-6 text-center text-sm">Couldn't load the help desk. <Button variant="link" onClick={() => refetch()}>Retry</Button></div>
        ) : items.length === 0 ? (
          <Empty className="border bg-white">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ChatsCircleIcon weight="duotone" /></EmptyMedia>
              <EmptyTitle>{status === "ACTIVE" && !query ? "All caught up" : "No requests"}</EmptyTitle>
              <EmptyDescription>{status === "ACTIVE" && !query ? "No complaints or support requests need attention right now." : "Nothing matches these filters."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className={`grid grid-cols-[minmax(0,1fr)] gap-2 ${isFetching ? "opacity-80" : ""}`}>
            {items.map((t) => (
              <li key={t.id} className="min-w-0">
                <button type="button" onClick={() => setSelectedId(t.id)}
                  className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-[var(--cc-border)] bg-white p-3 text-left hover:border-primary/40">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.unread ? "bg-primary" : "bg-transparent"}`} aria-label={t.unread ? "New customer message" : undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      {t.priority === "HIGH" && <WarningIcon weight="fill" className="shrink-0 text-red-600" aria-label="High priority" />}
                      <strong className="truncate text-sm">{t.subject}</strong>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {t.reference} · {TICKET_TYPES[t.type]?.label} · {categoryLabel(t.type, t.category)} · {t.customerName || t.customerPhone || "Customer"}{t.locationName && !activeLocationId ? ` · ${t.locationName}` : ""} · {formatTicketTime(t.updatedAt)}
                    </span>
                  </span>
                  <span className="bb-help-status" data-tone={TICKET_STATUS[t.status]?.tone}>{statusLabel(t.status, true)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {data?.totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <Button variant="outline" className="min-h-10" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="text-muted-foreground">Page {page + 1} of {data.totalPages}</span>
            <Button variant="outline" className="min-h-10" disabled={page + 1 >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </div>

      <TicketSheet key={selectedId ?? "none"} ticketId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}

function TicketSheet({ ticketId, onClose }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const endRef = useRef(null);
  const key = ["help-desk", "ticket", ticketId];
  const { data: ticket, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => getHelpDeskTicket(ticketId),
    enabled: !!ticketId,
    refetchInterval: 20_000,
  });
  const count = ticket?.messages?.length || 0;
  useEffect(() => { if (count) endRef.current?.scrollIntoView({ block: "end" }); }, [count]);

  const onUpdated = (next) => {
    queryClient.setQueryData(key, next);
    queryClient.invalidateQueries({ queryKey: ["help-desk", "queue"] });
  };
  const send = useMutation({
    mutationFn: () => replyToHelpDeskTicket(ticketId, reply.trim(), nextStatus || undefined),
    onSuccess: (next) => { setReply(""); setNextStatus(""); onUpdated(next); toast.success("Reply sent"); },
    onError: (e) => toast.error(errorMessage(e, "Couldn't send the reply.")),
  });
  const setStatus = useMutation({
    mutationFn: (s) => updateHelpDeskTicketStatus(ticketId, s),
    onSuccess: (next) => { onUpdated(next); toast.success(`Marked ${statusLabel(next.status, true).toLowerCase()}`); },
    onError: (e) => toast.error(errorMessage(e, "Couldn't update the status.")),
  });

  const closed = ticket?.status === "CLOSED";

  return (
    <Sheet open={!!ticketId} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        {isLoading || !ticket ? (
          <div className="grid gap-3 p-5">
            <SheetTitle className="sr-only">Loading request</SheetTitle>
            {isError ? <p role="alert" className="text-sm">Couldn't load this request.</p> : <><Skeleton className="h-6 w-3/4" /><Skeleton className="h-40" /></>}
          </div>
        ) : (
          <>
            <SheetHeader className="border-b p-4 pr-12">
              <div className="bb-help-meta">
                <span className="bb-help-status" data-tone={TICKET_STATUS[ticket.status]?.tone}>{statusLabel(ticket.status, true)}</span>
                <span>{ticket.reference}</span>
                <span>{TICKET_TYPES[ticket.type]?.label} · {categoryLabel(ticket.type, ticket.category)}</span>
                {ticket.priority === "HIGH" && <span className="font-semibold text-red-700">High priority</span>}
              </div>
              <SheetTitle className="text-left text-base">{ticket.subject}</SheetTitle>
              <SheetDescription render={<div />} className="grid gap-1 text-left text-xs">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{ticket.customerName || "Customer"}</span>
                  {ticket.customerPhone && <a href={`tel:${ticket.customerPhone}`} className="inline-flex min-h-8 items-center gap-1 font-semibold text-primary"><PhoneIcon /> {ticket.customerPhone}</a>}
                </span>
                <span>{[ticket.orderNumber && `Order ${ticket.orderNumber}`, ticket.locationName, `Opened ${formatTicketTime(ticket.createdAt)}`].filter(Boolean).join(" · ")}</span>
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 overflow-y-auto bg-[#faf7f8] p-4">
              <div className="bb-help-thread">
                {(ticket.messages || []).map((m) => (
                  <div key={m.id} className="bb-help-msg" data-author={m.authorType === "CUSTOMER" ? "STAFF" : m.authorType === "STAFF" ? "CUSTOMER" : "SYSTEM"}>
                    {m.authorType === "CUSTOMER" && <b>{ticket.customerName || "Customer"}</b>}
                    {m.authorType === "STAFF" && <span className="mb-0.5 block text-[11px] font-semibold opacity-80">{m.authorName || "Staff"}</span>}
                    {m.body}
                    {m.authorType !== "SYSTEM" && <small>{formatTicketTime(m.createdAt)}</small>}
                  </div>
                ))}
                <div ref={endRef} />
              </div>
            </div>

            <div className="grid gap-2 border-t bg-white p-3">
              {closed ? (
                <p className="text-center text-sm text-muted-foreground">The customer closed this request.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5" aria-label="Set status">
                    {STAFF_STATUS_CHOICES.filter((s) => s !== ticket.status).map((s) => (
                      <Button key={s} type="button" size="sm" variant="outline" className="min-h-9" disabled={setStatus.isPending}
                        onClick={() => setStatus.mutate(s)}>
                        {s === "RESOLVED" ? "Mark resolved" : s === "OPEN" ? "Reopen" : statusLabel(s, true)}
                      </Button>
                    ))}
                  </div>
                  <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) send.mutate(); }}>
                    <label htmlFor="help-desk-reply" className="sr-only">Reply to customer</label>
                    <Textarea id="help-desk-reply" rows={3} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the customer…" />
                    <div className="flex items-center gap-2">
                      <label htmlFor="help-desk-next" className="shrink-0 text-xs text-muted-foreground">After sending</label>
                      <select id="help-desk-next" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className="min-h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm">
                        <option value="">{ticket.status === "OPEN" ? "Mark in progress" : "Keep status"}</option>
                        <option value="WAITING_ON_CUSTOMER">Wait for customer</option>
                        <option value="RESOLVED">Mark resolved</option>
                      </select>
                      <Button type="submit" className="min-h-10" disabled={!reply.trim() || send.isPending}>{send.isPending ? "Sending…" : "Send"}</Button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
