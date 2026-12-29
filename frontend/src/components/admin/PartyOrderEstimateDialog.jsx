import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { submitPartyOrderEstimate } from "@/services/party-order-service";
import { partyName, sceneOf } from "@/lib/celebrations";
import { dayOf, partyProfit, priceError, priceRequest, priceTotals, rupees, totalOf } from "@/lib/partyOrders";
import PartyProfit from "./party/PartyProfit";

const HOLD = [[24, "1 day"], [48, "2 days"], [168, "1 week"]], digits = (value) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

/** Price a party from what it costs: dish by dish, or one amount for everything. The profit follows every key press.
 *  `agreed` is the price of the operator who is doing it; then that is the cost. */
export default function PartyOrderEstimateDialog({ order, agreed = null, operatorName, onClose }) {
  const client = useQueryClient(), day = dayOf(order), guests = order.numberOfPeople || 1, saved = (Array.isArray(order.menuItemDetails) ? order.menuItemDetails : []).filter((item) => item?.itemName);
  const text = (value) => (value == null ? "" : String(value));
  const [form, setForm] = useState(() => ({
    each: saved.some((item) => item.quotedPrice != null) || (agreed == null && !(totalOf(order) > 0)), amount: text(totalOf(order) ?? (Number(order.quotedTotal) || null)), cost: text(order.estimatedTotalExpense),
    rows: (saved.length ? saved : (order.menuItems || []).map((itemName) => ({ itemName }))).map((item) => ({ name: item.itemName, price: text(item.quotedPrice), cost: text(item.estimatedCost) })),
    note: order.estimateNote || "", team: order.adminNotes || "", hours: 48,
  }));
  const [error, setError] = useState(""), set = (change) => { setForm((f) => ({ ...f, ...change })); setError(""); };
  const row = (at, change) => set({ rows: form.rows.map((r, i) => (i === at ? { ...r, ...change } : r)) }), { total, cost } = priceTotals(form, guests, agreed), left = partyProfit(total, cost);
  const send = useMutation({ mutationFn: () => submitPartyOrderEstimate(order.id, priceRequest(form, agreed)), onSuccess: () => { client.invalidateQueries({ queryKey: ["party-orders"] }); toast.success("Price sent to the customer."); onClose(); }, onError: (failed) => setError(failed?.response?.data?.message || "The price didn’t go out. Please try again.") });
  const submit = (event) => { event.preventDefault(); const wrong = priceError(form, agreed); setError(wrong); if (!wrong) send.mutate(); };
  return <Dialog open onOpenChange={(open) => { if (!open && !send.isPending) onClose(); }}><DialogContent className="pr-dialog" data-event={sceneOf(order.eventType)}>
    <form onSubmit={submit} noValidate data-testid="party-price">
      <div className="pr-body"><DialogTitle>{totalOf(order) == null ? "Set the price" : "Change the price"}</DialogTitle>
        <DialogDescription>{order.userName || "Customer"}, {partyName(order.eventType).toLowerCase()} for {guests}{day ? ` on ${day.short}` : ""}{Number(order.budgetAmount) > 0 ? `. Budget ${rupees(order.budgetAmount)}` : ""}</DialogDescription>
        {agreed != null && <p className="pr-agreed">{operatorName} makes it for <b>{rupees(agreed)}</b>. That’s your cost, {rupees(agreed / guests)} a guest.</p>}
        <div className="pr-how" role="group" aria-label="How to price it"><button type="button" aria-pressed={form.each} onClick={() => set({ each: true })}>Dish by dish</button><button type="button" aria-pressed={!form.each} onClick={() => set({ each: false })}>Whole party</button></div>
        {form.each ? <div className="pr-rows" data-testid="party-estimate-items"><p className="pr-heads">Amounts are for one guest</p>
          {form.rows.map((r, i) => { const name = r.name || `dish ${i + 1}`, each = agreed == null ? partyProfit(r.price, r.cost === "" ? null : r.cost) : null; return <div key={i} data-two={agreed != null || undefined}>
            <input aria-label={`Dish ${i + 1}`} placeholder="Dish" value={r.name} maxLength={120} onChange={(event) => row(i, { name: event.target.value })} />
            <button type="button" aria-label={`Remove ${name}`} onClick={() => set({ rows: form.rows.filter((_, at) => at !== i) })}><XIcon size={17} weight="bold" /></button>
            <div>{agreed == null && <label>Making cost<input aria-label={`Making cost of ${name}`} inputMode="decimal" placeholder="₹0" value={r.cost} onChange={(event) => row(i, { cost: digits(event.target.value) })} /></label>}
              <label>Selling price<input aria-label={`Selling price of ${name}`} inputMode="decimal" placeholder="₹0" value={r.price} onChange={(event) => row(i, { price: digits(event.target.value) })} /></label>
              {agreed == null && <p data-bad={each?.profit < 0 || undefined}>{each?.profit < 0 ? "Loss" : "Profit"}<b>{each ? rupees(Math.abs(each.profit)) : "—"}</b></p>}</div></div>; })}
          <button type="button" className="pr-more" onClick={() => set({ rows: [...form.rows, { name: "", price: "", cost: "" }] })}><PlusIcon size={17} weight="bold" aria-hidden="true" />Add a dish</button></div>
          : <div className="pr-pair" data-one={agreed != null || undefined}>{agreed == null && <label className="pr-field">Making cost<input className="pr-amount" inputMode="decimal" placeholder="₹0" value={form.cost} onChange={(event) => set({ cost: digits(event.target.value) })} /></label>}
            <label className="pr-field">Selling price<input className="pr-amount" inputMode="decimal" placeholder="₹0" value={form.amount} onChange={(event) => set({ amount: digits(event.target.value) })} /></label></div>}
        <PartyProfit price={total} cost={cost} costName={agreed == null ? "Making cost" : `Paid to ${operatorName}`} />
        <label className="pr-field">Tell the customer <small>Optional</small><textarea rows={2} maxLength={2000} value={form.note} placeholder="Includes plates and serving staff" onChange={(event) => set({ note: event.target.value })} /></label>
        <label className="pr-field">Only for your team <small>Optional</small><textarea rows={2} maxLength={5000} value={form.team} onChange={(event) => set({ team: event.target.value })} /></label>
        <fieldset><legend>Hold this price for</legend><div className="pr-how">{HOLD.map(([hours, label]) => <button key={hours} type="button" aria-pressed={form.hours === hours} onClick={() => set({ hours })}>{label}</button>)}</div></fieldset>
        {error && <p className="pr-error" role="alert">{error}</p>}</div>
      <div className="pr-foot"><p><strong>{rupees(total)}</strong><span>{total > 0 ? `${rupees(total / guests)} a guest` : `${guests} guests`}{left && <b data-bad={left.profit < 0 || undefined}>{left.profit < 0 ? "You lose" : "You keep"} {rupees(Math.abs(left.profit))}</b>}</span></p><button type="submit" className="cl-go" disabled={send.isPending}>{send.isPending ? "Sending…" : "Send price"}</button></div>
    </form>
  </DialogContent></Dialog>;
}
PartyOrderEstimateDialog.propTypes = { order: PropTypes.object.isRequired, agreed: PropTypes.number, operatorName: PropTypes.string, onClose: PropTypes.func.isRequired };
