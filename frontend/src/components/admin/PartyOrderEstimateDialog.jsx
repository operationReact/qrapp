import { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { submitPartyOrderEstimate } from "@/services/party-order-service";
import { toast } from "sonner";
import { X, Plus } from "lucide-react";
import {
  ConfettiIcon,
  CalendarIcon,
  UsersIcon,
  CurrencyInrIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { Textarea } from "../ui/textarea";
import { Field, FieldContent, FieldLabel } from "../ui/field";
import { Input } from "../ui/input";
import { UserIcon } from "@phosphor-icons/react";

function formatCurrency(v) {
  if (!v && v !== 0) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(v);
}

function calcProfit(row) {
  const q = parseFloat(row.quotedPrice) || 0;
  const c = parseFloat(row.estimatedCost) || 0;
  return q - c;
}

export default function PartyOrderEstimateDialog({
  open,
  onOpenChange,
  order,
  onSubmitted,
}) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState([]);
  const [estimateNote, setEstimateNote] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [expiryHours, setExpiryHours] = useState(48);

  // Auto-populate rows from order's menu items when dialog opens
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (!open || prevOpenRef.current === open) return;
    prevOpenRef.current = open;
    if (!order) return;

    const existing =
      Array.isArray(order.menuItemDetails) && order.menuItemDetails.length > 0
        ? order.menuItemDetails
        : [];

    const nextRows =
      existing.length > 0
        ? existing.map((item) => ({
            itemName: item.itemName || "",
            quotedPrice:
              item.quotedPrice != null ? String(item.quotedPrice) : "",
            estimatedCost:
              item.estimatedCost != null ? String(item.estimatedCost) : "",
          }))
        : (Array.isArray(order.menuItems) ? order.menuItems : []).map(
            (name) => ({
              itemName: name,
              quotedPrice: "",
              estimatedCost: "",
            }),
          );

    setRows(nextRows);
    setEstimateNote(order.estimateNote || "");
    setAdminNotes(order.adminNotes || "");
  });

  useEffect(() => {
    if (!open) prevOpenRef.current = false;
  }, [open]);

  const submitMutation = useMutation({
    mutationFn: (data) => submitPartyOrderEstimate(order?.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["party-orders"] });
      onSubmitted?.();
      toast.success("Estimate submitted successfully");
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || "Failed to submit estimate");
    },
  });

  const updateRow = (idx, field, val) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)),
    );
  };

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      { itemName: "", quotedPrice: "", estimatedCost: "" },
    ]);

  const removeRow = (idx) =>
    setRows((prev) => prev.filter((_, i) => i !== idx));

  const people = order?.numberOfPeople || 1;

  const totals = rows.reduce(
    (acc, row) => {
      acc.revenue += (parseFloat(row.quotedPrice) || 0) * people;
      acc.expense += (parseFloat(row.estimatedCost) || 0) * people;
      return acc;
    },
    { revenue: 0, expense: 0 },
  );
  totals.profit = totals.revenue - totals.expense;

  const handleSubmit = (e) => {
    e.preventDefault();
    const validRows = rows.filter(
      (r) => r.itemName.trim() && r.quotedPrice && r.estimatedCost,
    );
    if (validRows.length === 0) {
      toast.error("Please add at least one menu item with pricing");
      return;
    }
    const invalidPrices = validRows.some(
      (r) => parseFloat(r.quotedPrice) <= 0 || parseFloat(r.estimatedCost) < 0,
    );
    if (invalidPrices) {
      toast.error("All prices must be positive");
      return;
    }
    submitMutation.mutate({
      menuItems: validRows.map((r) => ({
        itemName: r.itemName.trim(),
        quotedPrice: parseFloat(r.quotedPrice),
        estimatedCost: parseFloat(r.estimatedCost),
      })),
      estimateNote,
      adminNotes,
      currency: "INR",
      estimateExpiryHours: expiryHours,
    });
  };

  const handleOpenChange = (isOpen) => {
    if (!isOpen) {
      setRows([]);
      setEstimateNote("");
      setAdminNotes("");
      setExpiryHours(48);
    }
    onOpenChange(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-full max-w-[calc(100%-1rem)] min-w-0 flex-col gap-3 overflow-hidden p-4 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="pr-8 text-base md:text-lg">
            {order.estimatedAmount ? "Update Estimate" : "Prepare Estimate"}
          </DialogTitle>
          <DialogDescription className="text-secondary-foreground">
            {order?.userName ? (
              <span className="flex gap-1 items-center">
                <UserIcon weight="duotone" /> Order #{order.id} · {order.userName}
              </span>
            ) : (
              "Set per-item pricing and send estimate to customer."
            )}
          </DialogDescription>
        </DialogHeader>

        <form
          id={`send-party-estimate-${order.id}`}
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-0.5 pb-2 scroll-pb-4"
        >
          {/* Customer summary */}
          {order && (
            <div className="rounded-lg bg-muted/50 px-3 py-2">
              <p className="text-xs/relaxed text-secondary-foreground/60 uppercase font-medium mb-2">
                Event Details
              </p>
              <div className="grid grid-cols-2 place-items-start gap-x-3 gap-y-2 text-sm">
                {order.eventType && (
                  <div className="flex items-center gap-1.5 text-secondary-foreground">
                    <ConfettiIcon
                      weight="duotone"
                      className="size-3.5 text-primary shrink-0"
                    />
                    <span className="font-medium">{order.eventType}</span>
                  </div>
                )}
                {order.eventDateTime && (
                  <div className="flex items-center gap-1.5 font-medium text-secondary-foreground">
                    <CalendarIcon
                      weight="duotone"
                      className="size-3.5 text-primary shrink-0"
                    />
                    <span>
                      {new Date(order.eventDateTime).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                )}
                {order.numberOfPeople && (
                  <div className="flex items-center gap-1.5 font-medium text-secondary-foreground">
                    <UsersIcon
                      weight="duotone"
                      className="size-3.5 text-primary shrink-0"
                    />
                    <span>{order.numberOfPeople} people</span>
                  </div>
                )}
                {order.budgetAmount && (
                  <div className="flex items-center gap-1.5 text-secondary-foreground">
                    <CurrencyInrIcon
                      weight="duotone"
                      className="size-3.5 text-primary shrink-0"
                    />
                    <span className="font-medium">
                      {formatCurrency(order.budgetAmount)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Menu items table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium">Menu Items</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addRow}
              >
                <Plus size={13} className="mr-1" /> Add Item
              </Button>
            </div>

            <div className="grid gap-2" data-testid="party-estimate-items">
              {rows.map((row, idx) => {
                const profit = calcProfit(row);
                return (
                  <div key={idx} className="min-w-0 rounded-xl border border-input p-3 space-y-2">
                    <div className="flex items-end gap-2">
                      <label className="min-w-0 flex-1 text-xs font-medium">
                        Menu item {idx + 1}
                        <Input className="mt-1 h-10 text-base sm:text-sm" value={row.itemName} placeholder="Item name"
                          onChange={e=>updateRow(idx,"itemName",e.target.value)} />
                      </label>
                      <Button size="icon" variant="ghost" type="button" className="shrink-0 min-h-10 min-w-10" aria-label={`Remove item ${idx+1}`} onClick={()=>removeRow(idx)}><X size={16}/></Button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="min-w-0 text-xs font-medium">
                        Quote (₹ / person)
                        <Input className="mt-1 h-10 text-base sm:text-sm" type="number" inputMode="decimal" min="0" step="1" value={row.quotedPrice} placeholder="0" onChange={e=>updateRow(idx,"quotedPrice",e.target.value)}/>
                      </label>
                      <label className="min-w-0 text-xs font-medium">
                        Cost (₹ / person)
                        <Input className="mt-1 h-10 text-base sm:text-sm" type="number" inputMode="decimal" min="0" step="1" value={row.estimatedCost} placeholder="0" onChange={e=>updateRow(idx,"estimatedCost",e.target.value)}/>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="text-muted-foreground">Profit · {people} guests</span>
                      <span className={cn("font-semibold tabular-nums",profit>0?"text-emerald-600":profit<0?"text-red-500":"text-muted-foreground")}>
                        {row.quotedPrice && row.estimatedCost ? formatCurrency(profit*people) : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
              {rows.length===0 && <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Add a menu item to begin.</p>}
            </div>

            {/* Totals */}
            {rows.some((r) => r.quotedPrice || r.estimatedCost) && (
              <div className="mt-3 rounded-xl bg-muted/50 p-3 space-y-2 text-sm">
                <p className="text-secondary-foreground font-medium">
                  Total (per person × {people} people)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 [&>div]:min-w-0 [&>div>span]:block [&>div>span]:break-words">
                  <div>
                    <span className="text-muted-foreground">Revenue: </span>
                    <span className="font-semibold">
                      {formatCurrency(totals.revenue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Expense: </span>
                    <span className="font-semibold">
                      {formatCurrency(totals.expense)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Profit: </span>
                    <span
                      className={cn(
                        "font-bold",
                        totals.profit > 0 ? "text-emerald-600" : totals.profit < 0 ? "text-red-500" : "text-foreground",
                      )}
                    >
                      {totals.profit > 0 ? "+" : ""}
                      {formatCurrency(totals.profit)}
                    </span>
                  </div>
                  {order?.budgetAmount && (
                    <div>
                      <span className="text-muted-foreground">vs Budget: </span>
                      <span
                        className={cn(
                          "font-semibold",
                          totals.revenue - order.budgetAmount >= 0
                            ? "text-red-500"
                            : "text-emerald-600",
                        )}
                      >
                        {totals.revenue - order.budgetAmount >= 0 ? "+" : ""}
                        {formatCurrency(totals.revenue - order.budgetAmount)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Estimate note (visible to customer) */}
          <Field>
            <FieldLabel htmlFor="estimate-note">
              Estimate Note{" "}
              <span className="text-muted-foreground text-xs font-normal">
                (visible to customer)
              </span>
            </FieldLabel>

            <FieldContent>
              <Textarea
                value={estimateNote}
                id="estimate-note"
                name="estimate-note"
                onChange={(e) => setEstimateNote(e.target.value)}
                placeholder="e.g. Includes serving staff, setup, and cleanup…"
                rows={2}
                className="resize-none"
              />
            </FieldContent>
          </Field>

          {/* Admin notes (internal only) */}
          <Field>
            <FieldLabel htmlFor="admin-notes">
              Admin Notes{" "}
              <span className="text-red-500 text-xs font-normal">
                (internal only — not shown to customer)
              </span>
            </FieldLabel>
            <FieldContent>
              <Textarea
                id="admin-notes"
                name="admin-notes"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Internal notes, sourcing, special arrangements…"
                rows={2}
                className="resize-none"
              />
            </FieldContent>
          </Field>

          {/* Expiry hours */}
          <Field className="flex flex-wrap items-center gap-2">
            <FieldLabel htmlFor="expiry-hours">Estimate valid for</FieldLabel>
            <FieldContent>
              <Input
                name="expiry-hours"
                id="expiry-hours"
                type="number"
                min="1"
                max="720"
                value={expiryHours}
                onChange={(e) => setExpiryHours(Number(e.target.value))}
                className="w-20 rounded-lg border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring/50"
              />
            </FieldContent>
            <span className="text-sm text-muted-foreground">hours</span>
          </Field>
        </form>

        <DialogFooter className="shrink-0 gap-2 border-t pt-3 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            form={`send-party-estimate-${order.id}`}
            type="submit"
            disabled={submitMutation.isPending}
          >
            {submitMutation.isPending ? "Submitting…" : order.estimatedAmount ? "Update Estimate" : "Send Estimate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
