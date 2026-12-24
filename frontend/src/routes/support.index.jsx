import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, LifeBuoy, MessageSquareWarning } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getMySupportTickets } from "@/services/support-service";
import { TICKET_STATUS, TICKET_TYPES, categoryLabel, formatTicketTime, statusLabel } from "@/lib/supportTopics";
import "@/styles/help-centre.css";

export const Route = createFileRoute("/support/")({
  head: () => ({ meta: [{ title: "Help & Support | Bro & Bro" }] }),
  component: HelpCentre,
});

function HelpCentre() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const signedIn = !!user?.token;
  const { data: tickets = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["support", "mine"],
    queryFn: getMySupportTickets,
    enabled: signedIn,
    refetchInterval: 30_000,
  });
  const start = (type) => signedIn
    ? navigate({ to: "/support/new", search: { type } })
    : navigate({ to: "/login", state: { from: `/support/new?type=${type}` } });

  return (
    <main className="bb-help">
      <BackLink to="/" className="bb-help-back"><ChevronLeft size={18} aria-hidden="true" /> Back</BackLink>
      <header>
        <h1>Help &amp; Support</h1>
        <p className="bb-help-sub">Tell us what went wrong or what you need. Our team replies here, and you can follow every request until it's sorted.</p>
      </header>

      <div className="bb-help-actions">
        <button type="button" className="bb-help-action" onClick={() => start("COMPLAINT")}>
          <span className="bb-help-action-icon"><MessageSquareWarning size={22} aria-hidden="true" /></span>
          <span><strong>Raise a complaint</strong><span>{TICKET_TYPES.COMPLAINT.blurb}</span></span>
        </button>
        <button type="button" className="bb-help-action" onClick={() => start("SUPPORT")}>
          <span className="bb-help-action-icon"><LifeBuoy size={22} aria-hidden="true" /></span>
          <span><strong>Get help</strong><span>{TICKET_TYPES.SUPPORT.blurb}</span></span>
        </button>
      </div>

      <section aria-labelledby="my-requests" className="grid gap-2">
        <h2 id="my-requests" className="bb-help-section-title">My requests</h2>
        {!signedIn ? (
          <div className="bb-help-card bb-help-empty">
            <p className="mb-3">Sign in to raise a request and see replies from our team.</p>
            <Button onClick={() => navigate({ to: "/login", state: { from: "/support" } })}>Sign in</Button>
          </div>
        ) : isLoading ? (
          <div className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div>
        ) : isError ? (
          <div role="alert" className="bb-help-card bb-help-empty">Couldn't load your requests. <Button variant="link" onClick={() => refetch()}>Retry</Button></div>
        ) : tickets.length === 0 ? (
          <div className="bb-help-card bb-help-empty">No requests yet. When you raise one, you'll see it here.</div>
        ) : (
          <ul className="bb-help-list">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link to="/support/$ticketId" params={{ ticketId: String(t.id) }} className="bb-help-row" aria-label={`${t.subject}, ${statusLabel(t.status)}${t.unread ? ", new reply" : ""}`}>
                  {t.unread && <span className="bb-help-dot" aria-hidden="true" />}
                  <span className="bb-help-row-main">
                    <strong>{t.subject}</strong>
                    <small>{t.reference} · {TICKET_TYPES[t.type]?.label} · {categoryLabel(t.type, t.category)} · {formatTicketTime(t.updatedAt)}</small>
                  </span>
                  <span className="bb-help-status" data-tone={TICKET_STATUS[t.status]?.tone}>{statusLabel(t.status)}</span>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav className="bb-help-links" aria-label="More help">
        <Link to="/faqs">FAQs</Link>
        <Link to="/help-support">Help &amp; contact details</Link>
        <Link to="/grievance-redressal">Grievance redressal</Link>
        <Link to="/refund-cancellation-policy">Refunds &amp; cancellations</Link>
      </nav>
    </main>
  );
}
