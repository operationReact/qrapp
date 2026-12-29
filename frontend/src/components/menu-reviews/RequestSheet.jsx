import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/services";
import { readNumbers, reviewError } from "@/lib/menuReviews";
import { MENU_REVIEW_KEYS, sendItemsForApproval } from "@/services/menu-review-service";
import { Numbers, Payout, Sheet } from "./ReviewParts";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/menu-reviews.css";

const words = value => (value == null ? "" : String(Number(value)));

/** An operator's new item, or a new cost or profit for one they already sell. Bro & Bro approves it before anything changes. */
export function RequestSheet({ item, profit: approvedProfit, own, locationId, onClose }) {
  // `waiting`: they correct a request that Bro & Bro has not decided yet.
  const waiting = Boolean(item?.waiting);
  const queryClient = useQueryClient(), [form, setForm] = useState({ name: "", categoryName: "", description: "", isVeg: "YES" }), [cost, setCost] = useState(words(item?.estimatedCost)), [profit, setProfit] = useState(words(approvedProfit)), [note, setNote] = useState(""), [problem, setProblem] = useState("");
  const categories = useQuery({ queryKey: ["categories", locationId], queryFn: () => apiClient.get("/categories", { params: { locationId } }).then(r => r.data), enabled: !item, staleTime: 300_000 });
  const set = (key, value) => { setProblem(""); setForm(current => ({ ...current, [key]: value })); };
  const send = useMutation({ mutationFn: row => sendItemsForApproval({ locationId, fileName: item ? "Price change" : "New item", rows: [row], note }), onSuccess: result => {
    MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); toast.success(result?.items === 0 ? "Request taken back. Your approved numbers stay." : "Sent to Bro & Bro"); onClose();
  } });
  const submit = event => {
    event.preventDefault();
    const { numbers, problem: wrong } = readNumbers(cost, profit);
    const missing = item ? !waiting && !note.trim() && "Tell us why the numbers changed." : !form.name.trim() ? "Enter the item's name." : !form.categoryName.trim() && "Choose or type a category.";
    setProblem(missing || wrong || "");
    if (!missing && numbers) send.mutate(item ? { name: item.name, categoryName: item.category?.name, ...item.sent, ...numbers } : { ...form, name: form.name.trim(), categoryName: form.categoryName.trim(), ...numbers });
  };
  return <Sheet title={item ? `Change ${item.name}` : "Add an item"} busy={send.isPending} onClose={onClose}>
    <form id="menu-request" className="pf-body mr-item" noValidate onSubmit={submit}>
      {!item && <><label className="kh-field">Item name<input type="text" maxLength={200} autoComplete="off" value={form.name} onChange={e => set("name", e.target.value)} /></label>
        <label className="kh-field">Category<input type="text" list="menu-request-categories" maxLength={200} autoComplete="off" value={form.categoryName} onChange={e => set("categoryName", e.target.value)} /><datalist id="menu-request-categories">{(categories.data || []).map(({ id, name }) => <option key={id} value={name} />)}</datalist></label>
        <div className="pf-chips" role="group" aria-label="Veg or non-veg">{[["YES", "Veg"], ["NO", "Non-veg"]].map(([value, label]) => <button key={value} type="button" className="pf-chip" aria-pressed={form.isVeg === value} onClick={() => set("isVeg", value)}>{label}</button>)}</div></>}
      <Numbers cost={cost} profit={profit} onCost={value => { setProblem(""); setCost(value); }} onProfit={value => { setProblem(""); setProfit(value); }} />
      <Payout own={own} cost={cost} profit={profit} />
      {!item && <label className="kh-field">Description (optional)<input type="text" maxLength={250} autoComplete="off" value={form.description} onChange={e => set("description", e.target.value)} /></label>}
      <label className="kh-field">{item ? (waiting ? "Why did it change? (optional)" : "Why did it change?") : "Anything Bro & Bro should know? (optional)"}<textarea maxLength={1000} placeholder={item ? "Such as: chicken went up by ₹40 a kilo" : ""} value={note} onChange={e => { setProblem(""); setNote(e.target.value); }} /></label>
      {waiting && <p className="kh-note">Bro &amp; Bro will see these numbers instead of the ones you sent before.</p>}
      {item && item.onMenu !== false && <p className="kh-note">It stays on sale with the numbers you have now until this is approved.</p>}
    </form>
    {(problem || send.isError) && <p role="alert" className="iv-alert">{problem || reviewError(send.error, "It wasn't sent. Try again.")}</p>}
    <footer className="iv-foot"><button type="submit" form="menu-request" className="kh-btn kh-go" disabled={send.isPending}>{send.isPending ? "Sending…" : "Send for approval"}</button></footer>
  </Sheet>;
}
RequestSheet.propTypes = { own: PropTypes.bool, item: PropTypes.object, profit: PropTypes.number, locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired, onClose: PropTypes.func.isRequired };

/** The cost and profit of an item, in the menu editor of anyone who doesn't set prices. */
export function OperatorPay({ item, saved, own, locationId }) {
  const [asking, setAsking] = useState(false), approved = own ? item.estimatedCost != null && saved?.targetProfitPercent != null : saved?.operatorCredit != null;
  return <div className="kh mr-editor">
    {approved ? <Payout own={own} cost={item.estimatedCost} profit={saved.targetProfitPercent} approved /> : <p className="mr-warn">{own ? "This item has no approved cost and profit yet. Send them to Bro & Bro." : "Bro & Bro hasn't approved your cost and profit for this item yet. Send them so that your payout is fixed."}</p>}
    <button type="button" className="kh-btn" onClick={() => setAsking(true)}>{approved ? "Ask to change the cost or profit" : "Send cost and profit"}</button>
    {asking && <RequestSheet item={item} profit={saved?.targetProfitPercent} own={own} locationId={locationId} onClose={() => setAsking(false)} />}
  </div>;
}
OperatorPay.propTypes = { own: PropTypes.bool, item: PropTypes.object.isRequired, saved: PropTypes.object, locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]) };
