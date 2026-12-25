import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  CurrencyInrIcon,
  CalendarIcon,
  UsersIcon,
  MapPinIcon,
  PhoneIcon,
  ConfettiIcon,
  NoteIcon,
  UserIcon,
  ReceiptIcon,
  ChartLineIcon,
  MoneyIcon,
  CaretUpDownIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react";
import PartyOrderEstimateDialog from "./PartyOrderEstimateDialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { submitPartyOrderEstimate, updatePartyOrderStatus, markPartyOrderDelivered } from "@/services/party-order-service";
import { toast } from "sonner";
import CountdownTimer from "@/components/CountdownTimer";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../ui/collapsible";

const ESTIMATABLE_STATUSES = new Set([
  "NEW",
  "UNDER_REVIEW",
  "PENDING_ESTIMATE",
  "ESTIMATE_SENT",
]);

function formatDate(dateStr) {
  if (!dateStr) return "N/A";
  return new Date(dateStr).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatCurrency(amount) {
  if (amount == null) return null;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatK(amount) {
  if (amount == null) return "—";
  return formatCurrency(amount);
}

const STATUS_STYLES = {
  NEW: "bg-[var(--cc-info-bg)] text-[var(--cc-info)] border-[var(--cc-info)]/20",
  UNDER_REVIEW: "bg-[var(--cc-warning-bg)] text-[var(--cc-warning)] border-[var(--cc-warning)]/20",
  PENDING_ESTIMATE: "bg-[var(--cc-warning-bg)] text-[var(--cc-warning)] border-[var(--cc-warning)]/20",
  ESTIMATE_SENT: "bg-[var(--cc-info-bg)] text-[var(--cc-info)] border-[var(--cc-info)]/20",
  CONFIRMED: "bg-[var(--cc-success-bg)] text-[var(--cc-success)] border-[var(--cc-success)]/20",
  REJECTED: "bg-[var(--cc-error-bg)] text-[var(--cc-error)] border-[var(--cc-error)]/20",
  CANCELLED: "bg-[#F3F1EF] text-[var(--cc-muted-text)] border-[var(--cc-border)]",
  DELIVERED: "bg-[var(--cc-info-bg)] text-[var(--cc-info)] border-[var(--cc-info)]/20",
  COMPLETED: "bg-[var(--cc-success-bg)] text-[var(--cc-success)] border-[var(--cc-success)]/20",
};

function StatusBadge({ status }) {
  const cls =
    STATUS_STYLES[status] ?? "bg-[#F3F1EF] text-[var(--cc-muted-text)] border-[var(--cc-border)]";
  return (
    <Badge className={`h-6 ${cls}`}>
      {status?.toLowerCase().replace(/_/g, " ").replace(/^./, s => s.toUpperCase()) ?? "—"}
    </Badge>
  );
}

export default function PartyOrderCard({ order, onEstimateSubmitted }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showAllItems, setShowAllItems] = useState(false);
  const queryClient = useQueryClient();

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["party-orders"] });

  const updateStatus = useMutation({
    mutationFn: ({ status }) => updatePartyOrderStatus(order.id, status),
    onSuccess: () => { invalidate(); toast.success("Status updated"); },
    onError: (err) =>
      toast.error(err?.response?.data?.message || "Failed to update status"),
  });

  // The customer already saw this price, so it can go out as the estimate with one tap.
  const sendQuoted = useMutation({
    mutationFn: () => submitPartyOrderEstimate(order.id, { estimatedAmount: Number(order.quotedTotal), currency: "INR" }),
    onSuccess: () => { invalidate(); toast.success("Price confirmed and sent to the customer."); },
    onError: (err) => toast.error(err?.response?.data?.message || "Failed to send the price"),
  });

  const deliverMut = useMutation({
    mutationFn: () => markPartyOrderDelivered(order.id),
    onSuccess: () => {
      invalidate();
      toast.success("Marked as Delivered. Customer will be prompted to pay balance.");
    },
    onError: (err) =>
      toast.error(err?.response?.data?.message || "Failed to mark as delivered"),
  });

  const menuItems = Array.isArray(order.menuItems) ? order.menuItems : [];
  const CHIP_LIMIT = 5;
  const visibleItems = showAllItems ? menuItems : menuItems.slice(0, CHIP_LIMIT);
  const hiddenCount = menuItems.length - CHIP_LIMIT;

  const canEstimate = ESTIMATABLE_STATUSES.has(order.status);
  const canMarkUnderReview = order.status === "NEW";
  const canMarkDelivered = order.status === "CONFIRMED";

  const showFinancials = ["ESTIMATE_SENT", "ADVANCE_PENDING", "CONFIRMED", "DELIVERED", "COMPLETED"].includes(order.status);

  return (
    <>
      <Card data-testid="admin-party-order-card" className="gap-3 py-3 min-w-0 overflow-hidden rounded-[16px] border-[var(--cc-border)] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        {/* ── Header: customer + status ─────────────────────────── */}
        <CardHeader className="px-3 sm:px-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="mb-1 truncate text-[15px] font-semibold">
                Order #{order.id}
              </p>
              <p className="mb-1 flex items-center gap-1 truncate text-sm font-medium">
                <UserIcon weight="duotone" className="text-muted-foreground" />{" "}
                {order.userName}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={order.status} />
                {order.userPhone && (
                  <Link
                    className={buttonVariants({ variant: "shadow-white", size: "xs" })}
                    to={`tel:${order.userPhone}`}
                  >
                    <PhoneIcon weight="fill" />
                    Call Customer
                  </Link>
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-3 sm:px-4 grid grid-cols-2 gap-x-3 gap-y-2 items-start [&>div]:min-w-0">
          {order.estimatedAmount && (
            <div className="flex items-center gap-1.5 text-sm">
              <CurrencyInrIcon weight="duotone" className="size-3.5 text-primary shrink-0" />
              <p className="font-medium">{formatCurrency(order.estimatedAmount)}</p>
            </div>
          )}

          {canEstimate && Number(order.quotedTotal) > 0 && (
            <div className="col-span-full rounded-lg bg-muted px-3 py-2 text-sm">
              Customer was shown <strong>{formatCurrency(order.quotedTotal)}</strong> for this menu.
            </div>
          )}
          {order.inspiredByPostId && (
            <div className="col-span-full text-xs font-medium text-secondary-foreground">Came from the Wall of Happiness</div>
          )}

          {order.eventType && (
            <div className="flex items-center gap-1.5 text-sm text-secondary-foreground">
              <ConfettiIcon weight="duotone" className="size-3.5 text-primary shrink-0" />
              <span className="font-medium">{order.eventType}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5 text-sm font-medium text-secondary-foreground">
            <UsersIcon weight="duotone" className="size-3.5 text-primary shrink-0" />
            <span>{order.numberOfPeople} people</span>
          </div>

          <div className="flex items-center gap-1.5 text-sm font-medium text-secondary-foreground">
            <CalendarIcon weight="duotone" className="size-3.5 text-primary shrink-0" />
            <span>{formatDate(order.eventDateTime)}</span>
          </div>

          {order.venue && (
            <div className="flex items-center gap-1.5 text-sm font-medium text-secondary-foreground">
              <MapPinIcon weight="duotone" className="size-3.5 text-primary shrink-0" />
              <span className="break-words">{order.venue}</span>
            </div>
          )}

          {menuItems.length > 0 && (
            <div className="col-span-full">
              <p className="text-xs font-medium text-secondary-foreground mb-1.5">Menu</p>
              <ul className="flex flex-wrap gap-1.5 list-none [&>li]:rounded-md [&>li]:bg-muted [&>li]:px-2 [&>li]:py-1 [&>li]:text-xs [&>li]:break-words">
                {visibleItems.map((item, idx) => <li key={idx}>{item}</li>)}
                {!showAllItems && hiddenCount > 0 && (
                  <button
                    type="button"
                    className="inline-block rounded-full bg-muted text-muted-foreground px-2.5 py-0.5 text-[11px] font-medium leading-none hover:bg-accent transition-colors"
                    onClick={() => setShowAllItems(true)}
                  >
                    +{hiddenCount} more
                  </button>
                )}
                {showAllItems && menuItems.length > CHIP_LIMIT && (
                  <Button variant="link" size="xs" type="button" className="pl-0 w-fit" onClick={() => setShowAllItems(false)}>
                    Show less
                  </Button>
                )}
              </ul>
            </div>
          )}

          {/* ── Financial Summary collapsible ──────────────────────── */}
          {showFinancials && (
            <div className="col-span-full w-full">
              <Collapsible>
                <CollapsibleTrigger
                  className={buttonVariants({
                    variant: "secondary",
                    className: "w-full flex-start justify-between! aria-expanded:rounded-b-none",
                  })}
                >
                  <span className="text-sm font-medium">Financial Summary</span>
                  <CaretUpDownIcon />
                </CollapsibleTrigger>

                <CollapsibleContent className="bg-secondary rounded-lg p-4 pt-0 rounded-t-none data-closed:animate-collapsible-up data-open:animate-collapsible-down overflow-clip">
                  {(order.estimatedTotalAmount || order.estimatedAmount) && (
                    <div className="rounded-lg grid grid-cols-2 sm:grid-cols-3 gap-2 py-2 text-xs">
                      {/* Revenue */}
                      <div className="flex flex-col items-start gap-1 text-xs font-medium text-secondary-foreground">
                        <span className="flex items-center gap-1">
                          <CurrencyInrIcon weight="duotone" /> Revenue:
                        </span>
                        <span>{formatK(order.estimatedTotalAmount ?? order.estimatedAmount)}</span>
                      </div>

                      {order.estimatedTotalExpense != null && (
                        <div className="flex flex-col items-start gap-1 text-xs font-medium text-secondary-foreground">
                          <span className="flex items-center gap-0.5">
                            <ReceiptIcon weight="duotone" /> Expense:
                          </span>
                          <span>{formatK(order.estimatedTotalExpense)}</span>
                        </div>
                      )}

                      {order.estimatedTotalProfit != null && (
                        <div className="flex flex-col items-start gap-1 text-xs font-medium text-secondary-foreground">
                          <span className="flex items-center gap-1">
                            <ChartLineIcon weight="duotone" /> Profit:
                          </span>
                          <span className={cn("font-bold", order.estimatedTotalProfit > 0 ? "text-[var(--cc-success)]" : order.estimatedTotalProfit < 0 ? "text-[var(--cc-error)]" : "text-foreground")}>
                            {order.estimatedTotalProfit > 0 ? "+" : ""}
                            {formatK(order.estimatedTotalProfit)}
                          </span>
                        </div>
                      )}

                      {order.budgetAmount && (
                        <div className="flex flex-col items-start gap-1 text-xs font-medium text-secondary-foreground">
                          <span className="flex items-center gap-1">
                            <MoneyIcon weight="duotone" /> Customer Budget:
                          </span>
                          <span className="font-medium">{formatK(order.budgetAmount)}</span>
                          {order.estimatedTotalAmount && (
                            <span className={cn("font-semibold", order.estimatedTotalAmount - order.budgetAmount >= 0 ? "text-[var(--cc-error)]" : "text-[var(--cc-success)]")}>
                              ({order.estimatedTotalAmount - order.budgetAmount >= 0 ? "+" : ""}
                              {formatK(order.estimatedTotalAmount - order.budgetAmount)})
                            </span>
                          )}
                        </div>
                      )}

                      {/* ── Advance & Balance breakdown (shown after CONFIRMED) ── */}
                      {["CONFIRMED", "DELIVERED", "COMPLETED"].includes(order.status) && order.advancePaidAmount != null && (
                        <div className="col-span-full mt-2 pt-2 border-t border-muted-foreground/20 space-y-1.5">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Advance Paid (30%)</span>
                            <span className="font-semibold text-[var(--cc-success)]">
                              ✓ {formatCurrency(order.advancePaidAmount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Balance Due (70%)</span>
                            <span className={cn("font-semibold", order.balancePaid ? "text-[var(--cc-success)]" : "text-[var(--cc-warning)]")}>
                              {order.balancePaid
                                ? `✓ ${formatCurrency(order.balancePaidAmount)} (Paid)`
                                : formatCurrency(
                                    order.balanceAmount ??
                                    ((order.estimatedTotalAmount ?? order.estimatedAmount ?? 0) - (order.advancePaidAmount ?? 0))
                                  )
                              }
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Countdown / status notes */}
                  {order.status === "ESTIMATE_SENT" && order.estimateExpiresAt && (
                    <CountdownTimer targetDate={order.estimateExpiresAt} label="Estimate expires in" expiredLabel="Estimate expired" className="w-fit" />
                  )}
                  {order.status === "ADVANCE_PENDING" && (
                    <p className="text-xs text-muted-foreground mt-2">Waiting for advance payment from customer.</p>
                  )}
                  {order.status === "CONFIRMED" && order.eventDateTime && (
                    <CountdownTimer targetDate={order.eventDateTime} label="Event starts in" expiredLabel="Event date passed" />
                  )}
                  {order.status === "DELIVERED" && (
                    <p className="mt-2 text-xs font-medium text-[var(--cc-warning)]">⏳ Waiting for customer to pay balance.</p>
                  )}
                  {order.status === "COMPLETED" && (
                    <p className="mt-2 text-xs font-medium text-[var(--cc-success)]">✓ Full payment received. Order complete.</p>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </div>
          )}

          {/* Special notes */}
          {order.specialNotes && (
            <div className="border space-y-2 border-primary/10 col-span-2 w-full gap-1.5 text-xs bg-primary/5 rounded-lg px-2.5 py-2">
              <span className="flex font-medium items-center gap-2">
                <NoteIcon weight="duotone" className="size-3.5 text-primary shrink-0 mt-0.5" />
                Special Notes
              </span>
              <span className="leading-relaxed text-sm">{order.specialNotes}</span>
            </div>
          )}

          {/* Estimate note */}
          {order.estimateNote && (
            <div className="p-2 bg-muted/50 border border-muted w-full rounded-lg col-span-full">
              <span className="flex text-xs mb-1 font-medium items-center gap-2">
                <NoteIcon weight="duotone" className="size-3.5 shrink-0 mt-0.5" />
                Estimate Note
              </span>
              <p className="text-sm/relaxed">{order.estimateNote}</p>
            </div>
          )}

          {/* Admin actions */}
          <div className="flex flex-wrap col-span-2 w-full gap-2">
            {canMarkUnderReview && (
              <Button
                size="sm"
                variant="branded-secondary"
                className="flex-1 min-h-10 whitespace-normal"
                disabled={updateStatus.isPending}
                onClick={() => updateStatus.mutate({ status: "UNDER_REVIEW" })}
              >
                Mark Under Review
              </Button>
            )}
            {canEstimate && Number(order.quotedTotal) > 0 && (
              <Button className="flex-1" size="sm" disabled={sendQuoted.isPending} onClick={() => sendQuoted.mutate()}>
                {sendQuoted.isPending ? "Sending…" : `Confirm ₹${Number(order.quotedTotal).toLocaleString("en-IN")}`}
              </Button>
            )}
            {canEstimate && (
              <Button variant={Number(order.quotedTotal) > 0 ? "outline" : undefined} className="flex-1" size="sm" onClick={() => setDialogOpen(true)}>
                {order.estimatedAmount ? "Update Estimate" : "Send Estimate"}
              </Button>
            )}
            {canMarkDelivered && (
              <Button
                size="sm"
                variant="outline"
                className="h-11 flex-1 border-[var(--cc-info)]/30 text-[var(--cc-info)] hover:bg-[var(--cc-info-bg)]"
                disabled={deliverMut.isPending}
                onClick={() => deliverMut.mutate()}
              >
                <CheckCircleIcon weight="duotone" className="mr-1" />
                {deliverMut.isPending ? "Marking…" : "Mark Delivered"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <PartyOrderEstimateDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        order={order}
        onSubmitted={() => {
          setDialogOpen(false);
          onEstimateSubmitted?.();
        }}
      />
    </>
  );
}
