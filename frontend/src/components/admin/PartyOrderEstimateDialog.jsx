import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { submitPartyOrderEstimate } from "@/services/party-order-service";
import { partyName, sceneOf } from "@/lib/celebrations";
import { dayOf, priceError, priceRequest, priceTotals, rupees, totalOf } from "@/lib/partyOrders";

const HOLD = [[24, "1 day"], [48, "2 days"], [168, "1 week"]], digits = (value) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

/** Price a party: one amount for everything, or dish by dish with the profit worked out. */
export default function PartyOrderEstimateDialog({ order, onClose }) {
  const client = useQueryClient(), day = dayOf(order), guests = order.numberOfPeople || 1, saved = (Array.isArray(order.menuItemDetails) ? order.menuItemDetails : []).filter((item) => item?.itemName);
  const text = (value) => (value == null ? "" : String(value));
  const [form, setForm] = useState(() => ({
    each: saved.some((item) => item.quotedPrice != null) || !(totalOf(order) > 0), amount: text(totalOf(order) ?? (Number(order.quotedTotal) || null)),
    rows: (saved.length ? saved : (order.menuItems || []).map((itemName) => ({ itemName }))).map((item) => ({ name: item.itemName, price: text(item.quotedPrice), cost: text(item.estimatedCost) })),
    note: order.estimateNote || "", team: order.adminNotes || "", hours: 48,
  }));
  const [error, setError] = useState(""), set = (change) => { setForm((f) => ({ ...f, ...change })); setError(""); };
  const row = (at, change) => set({ rows: form.rows.map((r, i) => (i === at ? { ...r, ...change } : r)) }), sum = priceTotals(form, guests);
  const send = useMutation({ mutationFn: () => submitPartyOrderEstimate(order.id, priceRequest(form)), onSuccess: () => { client.invalidateQueries({ queryKey: ["party-orders"] }); toast.success("Price sent to the customer."); onClose(); }, onError: (failed) => setError(failed?.response?.data?.message || "The price didn’t go out. Please try again.") });
  const submit = (event) => { event.preventDefault(); const wrong = priceError(form); setError(wrong); if (!wrong) send.mutate(); };
  return <Dialog open onOpenChange={(open) => { if (!open && !send.isPending) onClose(); }}><DialogContent className="pr-dialog" data-event={sceneOf(order.eventType)}>
    <form onSubmit={submit} noValidate data-testid="party-price">
      <div className="pr-body"><DialogTitle>{totalOf(order) == null ? "Set the price" : "Change the price"}</DialogTitle>
        <DialogDescription>{order.userName || "Customer"}, {partyName(order.eventType).toLowerCase()} for {guests}{day ? ` on ${day.short}` : ""}{Number(order.budgetAmount) > 0 ? `. Budget ${rupees(order.budgetAmount)}` : ""}</DialogDescription>
        <div className="pr-how" role="group" aria-label="How to price it"><button type="button" aria-pressed={form.each} onClick={() => set({ each: true })}>Dish by dish</button><button type="button" aria-pressed={!form.each} onClick={() => set({ each: false })}>One price</button></div>
        {form.each ? <div className="pr-rows" data-testid="party-estimate-items"><div className="pr-heads" aria-hidden="true"><span>₹ for one guest</span><span>Price</span><span>Cost</span></div>
          {form.rows.map((r, i) => <div key={i}><input aria-label={`Dish ${i + 1}`} placeholder="Dish" value={r.name} maxLength={120} onChange={(event) => row(i, { name: event.target.value })} />
            <input aria-label={`Price of ${r.name || `dish ${i + 1}`}`} inputMode="decimal" placeholder="0" value={r.price} onChange={(event) => row(i, { price: digits(event.target.value) })} /><input aria-label={`Cost of ${r.name || `dish ${i + 1}`}`} inputMode="decimal" placeholder="0" value={r.cost} onChange={(event) => row(i, { cost: digits(event.target.value) })} />
            <button type="button" aria-label={`Remove ${r.name || `dish ${i + 1}`}`} onClick={() => set({ rows: form.rows.filter((_, at) => at !== i) })}><XIcon size={17} weight="bold" /></button></div>)}
          <button type="button" className="pr-more" onClick={() => set({ rows: [...form.rows, { name: "", price: "", cost: "" }] })}><PlusIcon size={17} weight="bold" aria-hidden="true" />Add a dish</button></div>
          : <label className="pr-field">Price for the whole party<input className="pr-amount" inputMode="decimal" placeholder="₹0" value={form.amount} onChange={(event) => set({ amount: digits(event.target.value) })} /></label>}
        <label className="pr-field">Tell the customer <small>Optional</small><textarea rows={2} maxLength={2000} value={form.note} placeholder="Includes plates and serving staff" onChange={(event) => set({ note: event.target.value })} /></label>
        <label className="pr-field">Only for your team <small>Optional</small><textarea rows={2} maxLength={5000} value={form.team} onChange={(event) => set({ team: event.target.value })} /></label>
        <fieldset><legend>Hold this price for</legend><div className="pr-how">{HOLD.map(([hours, label]) => <button key={hours} type="button" aria-pressed={form.hours === hours} onClick={() => set({ hours })}>{label}</button>)}</div></fieldset>
        {error && <p className="pr-error" role="alert">{error}</p>}</div>
      <div className="pr-foot"><p><strong>{rupees(sum.total)}</strong><span>{sum.total > 0 ? `${rupees(sum.total / guests)} a guest` : `${guests} guests`}{sum.profit != null && <b data-bad={sum.profit < 0 || undefined}>{sum.profit < 0 ? "Loss" : "Profit"} {rupees(Math.abs(sum.profit))}</b>}</span></p><button type="submit" className="cl-go" disabled={send.isPending}>{send.isPending ? "Sending…" : "Send price"}</button></div>
    </form>
  </DialogContent></Dialog>;
}
PartyOrderEstimateDialog.propTypes = { order: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired };
