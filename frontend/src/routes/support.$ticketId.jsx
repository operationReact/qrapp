import BackLink from "@/components/shared/BackLink";
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { closeMySupportTicket, getMySupportTicket, replyToMySupportTicket } from "@/services/support-service";
import { TICKET_STATUS, TICKET_TYPES, categoryLabel, formatTicketTime, isActiveStatus, statusLabel } from "@/lib/supportTopics";
import "@/styles/help-centre.css";

export const Route = createFileRoute("/support/$ticketId")({
  head: () => ({ meta: [{ title: "Your request | Bro & Bro" }] }),
  component: SupportTicketPage,
});

function errorMessage(error, fallback) {
  const data = error?.response?.data;
  return (typeof data === "string" && data) || data?.message || data?.error || fallback;
}

function SupportTicketPage() {
  const { ticketId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [reply, setReply] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    if (!user?.token) navigate({ to: "/login", state: { from: `/support/${ticketId}` }, replace: true });
  }, [user?.token, navigate, ticketId]);

  const key = ["support", "ticket", ticketId];
  const { data: ticket, isLoading, isError, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => getMySupportTicket(ticketId),
    enabled: !!user?.token,
    refetchInterval: 20_000,
  });
  const messageCount = ticket?.messages?.length || 0;
  useEffect(() => { if (messageCount) endRef.current?.scrollIntoView({ block: "end" }); }, [messageCount]);

  const onUpdated = (next) => {
    queryClient.setQueryData(key, next);
    queryClient.invalidateQueries({ queryKey: ["support", "mine"] });
  };
  const send = useMutation({
    mutationFn: (text) => replyToMySupportTicket(ticketId, text),
    onSuccess: (next) => { setReply(""); onUpdated(next); },
    onError: (e) => toast.error(errorMessage(e, "Couldn't send your reply.")),
  });
  const close = useMutation({
    mutationFn: () => closeMySupportTicket(ticketId),
    onSuccess: (next) => { onUpdated(next); toast.success("Request closed. Thanks for letting us know."); },
    onError: (e) => toast.error(errorMessage(e, "Couldn't close the request.")),
  });

  if (isLoading || !user?.token) {
    return <main className="bb-help"><Skeleton className="h-8 w-40" /><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /></main>;
  }
  if (isError || !ticket) {
    const notFound = error?.response?.status === 404 || error?.response?.status === 400;
    return (
      <main className="bb-help">
        <BackLink to="/support" className="bb-help-back"><ChevronLeft size={18} aria-hidden="true" /> Back</BackLink>
        <div role="alert" className="bb-help-card bb-help-empty">
          {notFound ? "We couldn't find this request." : "Couldn't load this request."}
          {!notFound && <Button variant="link" onClick={() => refetch()}>Retry</Button>}
        </div>
      </main>
    );
  }

  const closed = ticket.status === "CLOSED";
  const canReply = !closed;
  const trimmed = reply.trim();

  return (
    <main className="bb-help">
      <BackLink to="/support" className="bb-help-back"><ChevronLeft size={18} aria-hidden="true" /> Back</BackLink>
      <header className="grid gap-2">
        <div className="bb-help-meta">
          <span className="bb-help-status" data-tone={TICKET_STATUS[ticket.status]?.tone}>{statusLabel(ticket.status)}</span>
          <span>{ticket.reference}</span>
          <span>{TICKET_TYPES[ticket.type]?.label} · {categoryLabel(ticket.type, ticket.category)}</span>
        </div>
        <h1 className="text-xl">{ticket.subject}</h1>
        <div className="bb-help-meta">
          {ticket.orderNumber && <span>Order {ticket.orderNumber}</span>}
          {ticket.locationName && <span>{ticket.locationName}</span>}
          <span>Opened {formatTicketTime(ticket.createdAt)}</span>
        </div>
      </header>

      <section className="bb-help-thread" aria-label="Conversation" aria-live="polite">
        {(ticket.messages || []).map((m) => (
          <div key={m.id} className="bb-help-msg" data-author={m.authorType}>
            {m.authorType === "STAFF" && <b>{m.authorName || "Support team"}</b>}
            {m.body}
            {m.authorType !== "SYSTEM" && <small>{formatTicketTime(m.createdAt)}</small>}
          </div>
        ))}
        <div ref={endRef} />
      </section>

      {ticket.status === "WAITING_ON_CUSTOMER" && (
        <p className="bb-help-note">Our team needs a reply from you to continue.</p>
      )}

      {canReply ? (
        <form className="bb-help-composer bb-help-card" onSubmit={(e) => { e.preventDefault(); if (trimmed) send.mutate(trimmed); }}>
          <label htmlFor="support-reply" className="text-sm font-semibold">
            {ticket.status === "RESOLVED" ? "Still not sorted? Reply to reopen" : "Reply"}
          </label>
          <Textarea id="support-reply" value={reply} rows={3} maxLength={2000} onChange={(e) => setReply(e.target.value)} placeholder="Write a message…" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isActiveStatus(ticket.status) || ticket.status === "RESOLVED" ? (
              <AlertDialog>
                <AlertDialogTrigger render={<Button type="button" variant="ghost" className="min-h-11 px-2 text-muted-foreground" />}>
                  {ticket.status === "RESOLVED" ? "All sorted, close it" : "Close request"}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Close this request?</AlertDialogTitle>
                    <AlertDialogDescription>You won't be able to reply to it afterwards. You can always raise a new one.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep open</AlertDialogCancel>
                    <AlertDialogAction onClick={() => close.mutate()}>Close request</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : <span />}
            <Button type="submit" className="min-h-11" disabled={!trimmed || send.isPending}>{send.isPending ? "Sending…" : "Send"}</Button>
          </div>
        </form>
      ) : (
        <div className="bb-help-card bb-help-empty">
          This request is closed. <Link to="/support/new" search={{ type: ticket.type }} className="font-semibold text-primary">Raise a new one</Link>
        </div>
      )}
    </main>
  );
}
