import BackLink from "@/components/shared/BackLink";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, LifeBuoy, MessageSquareWarning, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getMyOrders } from "@/services/order-service";
import { createSupportTicket } from "@/services/support-service";
import { TICKET_CATEGORIES, TICKET_TYPES, initialTicketDraft } from "@/lib/supportTopics";
import "@/styles/help-centre.css";

export const Route = createFileRoute("/support/new")({
  validateSearch: (search) => ({
    type: typeof search.type === "string" ? search.type : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    orderId: search.orderId != null ? String(search.orderId) : undefined,
  }),
  head: () => ({ meta: [{ title: "New request | Bro & Bro" }] }),
  component: NewSupportRequest,
});

const SUBJECT_MAX = 140;
const MESSAGE_MAX = 2000;

function shortOrder(order) {
  const n = order?.orderNumber || "";
  return /^.+-\d{8}-\d+$/.test(n) ? `#${n.split("-").at(-1)}` : n || `#${order?.id}`;
}

function errorMessage(error) {
  const data = error?.response?.data;
  return (typeof data === "string" && data) || data?.message || data?.error || "Couldn't send your request. Please try again.";
}

function NewSupportRequest() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const draft = useMemo(() => initialTicketDraft(search), [search]);

  const [type, setType] = useState(draft.type || "");
  const [category, setCategory] = useState(draft.category);
  const [orderId, setOrderId] = useState(draft.orderId ? String(draft.orderId) : "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!user?.token) {
      const qs = new URLSearchParams(Object.entries(search).filter(([, v]) => v)).toString();
      navigate({ to: "/login", state: { from: `/support/new${qs ? `?${qs}` : ""}` }, replace: true });
    }
  }, [user?.token, navigate, search]);

  const { data: orders = [] } = useQuery({ queryKey: ["orders", "me"], queryFn: getMyOrders, enabled: !!user?.token, staleTime: 60_000 });
  const recentOrders = useMemo(() => (Array.isArray(orders) ? orders : []).slice(0, 15), [orders]);
  const selectedOrder = recentOrders.find((o) => String(o.id) === orderId);

  const create = useMutation({
    mutationFn: createSupportTicket,
    onSuccess: (ticket) => {
      queryClient.invalidateQueries({ queryKey: ["support", "mine"] });
      toast.success(`Request ${ticket.reference} sent. We'll reply here.`);
      navigate({ to: "/support/$ticketId", params: { ticketId: String(ticket.id) }, replace: true });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const categories = type ? TICKET_CATEGORIES[type] : [];
  const problems = {
    type: !type && "Choose what you need help with.",
    category: !category && "Pick a topic.",
    subject: !subject.trim() && "Add a short summary.",
    message: message.trim().length < 10 && "Tell us a little more (at least 10 characters).",
  };
  const valid = !Object.values(problems).some(Boolean);

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || create.isPending) return;
    create.mutate({
      type, category,
      subject: subject.trim(),
      message: message.trim(),
      orderId: orderId ? Number(orderId) : null,
      locationId: orderId ? null : activeLocationId || null,
    });
  };

  const pickType = (next) => {
    setType(next);
    if (!TICKET_CATEGORIES[next].some(([id]) => id === category)) setCategory("");
  };

  return (
    <main className="bb-help">
      <BackLink to="/support" className="bb-help-back"><ChevronLeft size={18} aria-hidden="true" /> Back</BackLink>
      <header>
        <h1>{type === "COMPLAINT" ? "Raise a complaint" : type === "SUPPORT" ? "Get help" : "New request"}</h1>
        <p className="bb-help-sub">Our team usually replies within a few hours during food-court opening times.</p>
      </header>

      <form className="bb-help-form" onSubmit={submit} noValidate>
        <fieldset className="bb-help-field">
          <legend className="mb-1.5">What do you need?</legend>
          <div className="bb-help-actions">
            {[["COMPLAINT", <MessageSquareWarning key="i" size={20} aria-hidden="true" />, "Complaint"], ["SUPPORT", <LifeBuoy key="i" size={20} aria-hidden="true" />, "Help or question"]].map(([id, icon, label]) => (
              <button key={id} type="button" className="bb-help-action" aria-pressed={type === id} onClick={() => pickType(id)}>
                <span className="bb-help-action-icon">{icon}</span>
                <span><strong>{label}</strong><span>{TICKET_TYPES[id].blurb}</span></span>
              </button>
            ))}
          </div>
          {touched && problems.type && <small role="alert" className="text-destructive">{problems.type}</small>}
        </fieldset>

        {type && (
          <fieldset className="bb-help-field">
            <legend className="mb-1.5">Topic</legend>
            <div className="bb-help-topics">
              {categories.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>
              ))}
            </div>
            {touched && problems.category && <small role="alert" className="text-destructive">{problems.category}</small>}
          </fieldset>
        )}

        {(category === "FOOD_SAFETY" || category === "HYGIENE") && (
          <p className="bb-help-note"><ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            We treat this as urgent. If anyone feels unwell, please get medical help first, and keep any leftover food or packaging if you can.</p>
        )}

        <label className="bb-help-field">
          Related order <small>Optional. Linking the order helps us check what happened.</small>
          <select className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-normal" value={orderId} onChange={(e) => setOrderId(e.target.value)}>
            <option value="">No order</option>
            {orderId && !selectedOrder && <option value={orderId}>Order #{orderId}</option>}
            {recentOrders.map((o) => (
              <option key={o.id} value={String(o.id)}>{shortOrder(o)} · {o.locationName || "Bro & Bro"} · {o.status?.replaceAll("_", " ").toLowerCase()}</option>
            ))}
          </select>
        </label>

        <label className="bb-help-field">
          Summary
          <Input value={subject} maxLength={SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)}
            placeholder={type === "COMPLAINT" ? "e.g. Paneer roll was missing from my order" : "e.g. Refund not received yet"}
            aria-invalid={touched && !!problems.subject} className="h-11 font-normal" />
          {touched && problems.subject && <small role="alert" className="text-destructive">{problems.subject}</small>}
        </label>

        <label className="bb-help-field">
          Details
          <Textarea value={message} maxLength={MESSAGE_MAX} rows={6} onChange={(e) => setMessage(e.target.value)}
            placeholder="What happened? Include anything that helps us sort it out quickly."
            aria-invalid={touched && !!problems.message} className="font-normal" />
          <small className="flex justify-between gap-2">
            <span role={touched && problems.message ? "alert" : undefined} className={touched && problems.message ? "text-destructive" : ""}>{touched && problems.message ? problems.message : "Please don't share card numbers or passwords."}</span>
            <span aria-hidden="true">{message.length}/{MESSAGE_MAX}</span>
          </small>
        </label>

        <Button type="submit" size="lg" className="h-12 w-full rounded-xl" disabled={create.isPending}>
          {create.isPending ? "Sending…" : "Send request"}
        </Button>
      </form>
    </main>
  );
}
