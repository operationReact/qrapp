import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon, ListIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useSidebar } from "@/components/ui/sidebar";
import { ITEM_STATUS, money, operatorPaid, readNumbers, reviewError } from "@/lib/menuReviews";
import { getMyMenuItems, MENU_REVIEW_KEYS, replyAboutItem } from "@/services/menu-review-service";
import { Art } from "./Art";
import { Numbers, Payout, Sheet, Status, Talk } from "./ReviewParts";
import { RequestSheet } from "./RequestSheet";

const RANK = { ASKED: 0, WAITING: 1, REJECTED: 2, APPROVED: 3 };

/** The operator's side: every item they sent, where it is, and what they are paid for it. */
export function MyItems({ locationId, own, adding, onAdding }) {
  const { toggleSidebar } = useSidebar(), [status, setStatus] = useState("ALL"), [search, setSearch] = useState(""), [opened, setOpened] = useState(null), [again, setAgain] = useState(null);
  const saved = useQuery({ queryKey: ["my-menu-items", locationId], queryFn: () => getMyMenuItems(locationId) }), items = saved.data || [];
  const count = key => items.filter(item => item.status === key).length, asked = count("ASKED"), waiting = count("WAITING"), find = search.trim().toLowerCase();
  const shown = items.filter(item => (status === "ALL" || item.status === status) && `${item.name} ${item.category}`.toLowerCase().includes(find)).sort((a, b) => RANK[a.status] - RANK[b.status]);
  const item = items.find(({ id }) => id === opened);
  return <main className="kh pa pa-screen mr">
    <section className="ptn-hero is-list">
      <div className="pa-bar"><button type="button" className="pa-glass pa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><h1>Menu approvals</h1><p>{asked ? `${asked} ${asked === 1 ? "needs" : "need"} your answer` : waiting ? `${waiting} with Bro & Bro` : "Send items for Bro & Bro to approve"}</p>
        <button type="button" className="pa-gold" onClick={() => onAdding(true)}><PlusIcon weight="bold" />Add item</button></div>
      <Art />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <p className="kh-empty" role="alert"><b>Your items couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
      {saved.isSuccess && !items.length && <p className="kh-empty"><b>Nothing sent yet</b>Add one item here, or <Link to="/admin/menu-bulk-upload" className="mr-inline">upload your whole menu from Excel</Link>. Each item goes on the menu once Bro &amp; Bro approves it.</p>}
      {items.length > 0 && <>
        <div className="mr-filters" role="group" aria-label="Show">{["ALL", ...Object.keys(ITEM_STATUS)].filter(key => key === "ALL" || key === status || count(key)).map(key => <button key={key} type="button" data-status={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{key === "ALL" ? "All" : ITEM_STATUS[key].theirs}<b>{key === "ALL" ? items.length : count(key)}</b></button>)}</div>
        {items.length > 6 && <input type="search" className="pa-find" aria-label="Search items" placeholder="Item or category" value={search} onChange={e => setSearch(e.target.value)} />}
        {!shown.length && <p className="kh-empty">No item matches that.</p>}
        {shown.length > 0 && <section className="mr-group"><ul>{shown.map(row => <li key={row.id}><button type="button" onClick={() => setOpened(row.id)}>
          <span className="mr-main"><b>{row.name}</b><small>Cost {money(row.cost)}, profit {Number(row.profitPercent)}% of cost</small><Status of={row.status} theirs /></span>
          <span className="mr-price"><b>{money(operatorPaid(row.cost, row.profitPercent))}</b><small>{own ? "cost + profit" : "you receive"}</small></span><CaretRightIcon weight="bold" /></button></li>)}</ul></section>}
      </>}
    </section>
    {item && <ItemSheet key={item.id} item={item} own={own} locationId={locationId} onAgain={() => { setOpened(null); setAgain(item); }} onClose={() => setOpened(null)} />}
    {again && <RequestSheet item={{ name: again.name, category: { name: again.category }, estimatedCost: again.cost, waiting: again.status === "WAITING", onMenu: Boolean(again.onMenu), sent: { description: again.description, isVeg: again.isVeg } }} profit={Number(again.profitPercent)} own={own} locationId={locationId} onClose={() => setAgain(null)} />}
    {adding && <RequestSheet own={own} locationId={locationId} onClose={() => onAdding(false)} />}
  </main>;
}
MyItems.propTypes = { own: PropTypes.bool, locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired, adding: PropTypes.bool, onAdding: PropTypes.func.isRequired };

function ItemSheet({ item, own, locationId, onAgain, onClose }) {
  const queryClient = useQueryClient(), asked = item.status === "ASKED", suggested = item.suggestedCost != null || item.suggestedProfitPercent != null;
  const theirs = { cost: Number(item.suggestedCost ?? item.cost), profit: Number(item.suggestedProfitPercent ?? item.profitPercent) };
  const [cost, setCost] = useState(String(Number(item.cost))), [profit, setProfit] = useState(String(Number(item.profitPercent))), [message, setMessage] = useState(""), [problem, setProblem] = useState("");
  const reply = useMutation({ mutationFn: answer => replyAboutItem(item.id, { locationId, ...answer }), onSuccess: () => { MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); toast.success("Sent to Bro & Bro", { position: "top-center" }); onClose(); } });
  const answer = event => {
    event.preventDefault();
    const { numbers, problem: wrong } = readNumbers(cost, profit), missing = !message.trim() && "Write your answer.";
    setProblem(wrong || missing || "");
    if (numbers && !missing) reply.mutate({ message: message.trim(), ...numbers });
  };
  return <Sheet title={item.name} busy={reply.isPending} onClose={onClose}>
    <form id="menu-answer" className="pf-body mr-item" noValidate onSubmit={answer}>
      <div className="mr-sent"><Status of={item.status} theirs /></div>
      <Talk messages={item.messages} mine />
      {asked && suggested && <section className="mr-suggest"><h3>Bro &amp; Bro suggests {money(theirs.cost)} cost, profit {theirs.profit}% of cost</h3><p>{own ? "That makes" : "You'd receive"} {money(operatorPaid(theirs.cost, theirs.profit))} for each one, instead of {money(operatorPaid(item.cost, item.profitPercent))}.</p>
        <button type="button" className="kh-btn" disabled={reply.isPending} onClick={() => reply.mutate({ cost: theirs.cost, profitPercent: theirs.profit })}>Accept these</button></section>}
      {asked ? <><h3 className="mr-h">{suggested ? "Or explain your numbers" : "Your answer"}</h3><Numbers cost={cost} profit={profit} onCost={value => { setProblem(""); setCost(value); }} onProfit={value => { setProblem(""); setProfit(value); }} />
        <Payout own={own} cost={cost} profit={profit} />
        <label className="kh-field">Why these numbers?<textarea maxLength={1000} placeholder="Such as: we use basmati rice and 150 g of paneer" value={message} onChange={e => { setProblem(""); setMessage(e.target.value); }} /></label></>
        : <Payout own={own} cost={item.cost} profit={item.profitPercent} approved={item.status === "APPROVED"} />}
      {item.status === "WAITING" && <p className="kh-note">{!item.onMenu ? "It goes on the menu once it's approved." : "It stays on sale with your earlier numbers until this is approved."}</p>}
    </form>
    {(problem || reply.isError) && <p role="alert" className="iv-alert">{problem || reviewError(reply.error, "It wasn't sent. Try again.")}</p>}
    {asked ? <footer className="iv-foot"><button type="submit" form="menu-answer" className="kh-btn kh-go" disabled={reply.isPending}>{reply.isPending ? "Sending…" : "Send answer"}</button></footer>
      : <footer className="iv-foot"><button type="button" className="kh-btn" onClick={onAgain}>{item.status === "WAITING" ? "Edit cost or profit" : item.status === "APPROVED" ? "Ask to change the cost or profit" : "Send again with changes"}</button></footer>}
  </Sheet>;
}
ItemSheet.propTypes = { own: PropTypes.bool, item: PropTypes.object.isRequired, locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired, onAgain: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
