import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CaretDownIcon, ChatCircleTextIcon, PencilSimpleIcon, PlusIcon, TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { money, onMenu, operatorPaid, readNumbers, reviewError } from "@/lib/menuReviews";
import { getMyMenuItems, MENU_REVIEW_KEYS, replyAboutItem } from "@/services/menu-review-service";
import { Box, DeleteSheet, SelectButton, SelectDock, useDeletion } from "./DeleteItems";
import { CostBar, Find, Hero, Numbers, Status, Tabs, Talk, Veg } from "./ReviewParts";
import { RequestSheet } from "./RequestSheet";

const RANK = { ASKED: 0, WAITING: 1, REJECTED: 2, APPROVED: 3 }, place = PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired;

/** The operator's side: every item they sent, where it is, and what they are paid for it. */
export function MyItems({ locationId, own, adding, onAdding }) {
  const [status, setStatus] = useState("ALL"), [search, setSearch] = useState(""), [opened, setOpened] = useState(null), [again, setAgain] = useState(null), deletion = useDeletion(locationId), { choosing } = deletion;
  const saved = useQuery({ queryKey: ["my-menu-items", locationId], queryFn: () => getMyMenuItems(locationId) }), items = saved.data || [];
  const count = key => items.filter(item => item.status === key).length, asked = count("ASKED"), waiting = count("WAITING"), approved = count("APPROVED"), find = search.trim().toLowerCase();
  const shown = items.filter(item => (status === "ALL" || item.status === status) && `${item.name} ${item.category}`.toLowerCase().includes(find)).sort((a, b) => RANK[a.status] - RANK[b.status]);
  const title = asked ? `${asked} ${asked === 1 ? "needs" : "need"} your answer` : waiting ? `${waiting} being checked` : items.length ? "All answered" : "Menu approvals";
  const note = !items.length ? "Send items for Bro & Bro to approve" : [asked && waiting && `${waiting} being checked`, approved && `${approved} approved`].filter(Boolean).join(", ") || "Bro & Bro will answer here";
  return <main className="kh mr">
    <Hero title={title} note={note}><button type="button" onClick={() => onAdding(true)}><PlusIcon weight="bold" />Add item</button><Link to="/admin/menu-bulk-upload"><UploadSimpleIcon weight="bold" />Upload Excel</Link></Hero>
    {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
    {saved.isError && <p className="kh-empty" role="alert"><b>Your items couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
    {saved.isSuccess && !items.length && <p className="kh-empty"><b>Nothing sent yet</b>Add one item, or upload your whole menu from Excel. Each item goes on the menu once Bro &amp; Bro approves it.</p>}
    {items.length > 0 && <>
      <Tabs items={items} status={status} theirs onPick={key => { setStatus(key); setOpened(null); }} />
      <div className="mr-tools"><Find value={search} onChange={setSearch} /><SelectButton deletion={deletion} /></div>
      {!shown.length && <p className="kh-empty">{find ? "No item matches that." : "No item here."}</p>}
      <ul className="mr-list">{shown.map((row, n) => { const open = !choosing && opened === row.id; return <li key={row.id} data-open={open || undefined} data-gone={deletion.isGone(row.id) || undefined} style={{ "--n": Math.min(n, 9) }}>
        <button type="button" className="mr-row" {...(choosing ? { "aria-pressed": deletion.picked.includes(row.id) } : { "aria-expanded": open })} onClick={() => (choosing ? deletion.pick(row.id) : setOpened(open ? null : row.id))}>
          {choosing && <Box on={deletion.picked.includes(row.id)} />}<Veg is={row.isVeg} /><span className="mr-main"><b>{row.name}</b><Status item={row} theirs /></span>
          <span className="mr-sum"><b>{money(operatorPaid(row.cost, row.profitPercent))}</b><small>{own ? "cost + profit" : "you receive"}</small></span>{!choosing && <CaretDownIcon weight="bold" className="mr-caret" aria-hidden="true" />}</button>
        {open && <Details item={row} own={own} locationId={locationId} onAgain={() => setAgain(row)} onDelete={() => deletion.ask([row])} />}</li>; })}</ul>
      {choosing && <SelectDock deletion={deletion} shown={shown} />}
    </>}
    {again && <RequestSheet item={{ name: again.name, category: { name: again.category }, estimatedCost: again.cost, waiting: again.status === "WAITING", onMenu: onMenu(again), sent: { description: again.description, isVeg: again.isVeg } }} profit={Number(again.profitPercent)} own={own} locationId={locationId} onClose={() => setAgain(null)} />}
    {adding && <RequestSheet own={own} locationId={locationId} onClose={() => onAdding(false)} />}
    <DeleteSheet deletion={deletion} them="Bro & Bro" />
  </main>;
}
MyItems.propTypes = { own: PropTypes.bool, locationId: place, adding: PropTypes.bool, onAdding: PropTypes.func.isRequired };

/** What opens under an item: its numbers, what was said, and everything that can be done with it. */
function Details({ item, own, locationId, onAgain, onDelete }) {
  const queryClient = useQueryClient(), box = useRef(null), asked = item.status === "ASKED", suggested = asked && (item.suggestedCost != null || item.suggestedProfitPercent != null);
  const theirs = { cost: Number(item.suggestedCost ?? item.cost), profit: Number(item.suggestedProfitPercent ?? item.profitPercent) };
  const [answering, setAnswering] = useState(false), [cost, setCost] = useState(String(Number(item.cost))), [profit, setProfit] = useState(String(Number(item.profitPercent))), [message, setMessage] = useState(""), [problem, setProblem] = useState("");
  const reply = useMutation({ mutationFn: answer => replyAboutItem(item.id, { locationId, ...answer }), onSuccess: () => { MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); setAnswering(false); toast.success("Sent to Bro & Bro", { position: "top-center" }); } });
  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => { const wait = setTimeout(() => { const card = box.current?.closest("li"); card?.scrollIntoView({ block: card.offsetHeight > window.innerHeight - 220 ? "start" : "nearest", behavior: still() ? "auto" : "smooth" }); }, still() ? 0 : 280); return () => clearTimeout(wait); }, [answering]);
  const answer = event => {
    event.preventDefault();
    const { numbers, problem: wrong } = readNumbers(cost, profit), missing = !message.trim() && "Write your answer.";
    setProblem(wrong || missing || "");
    if (numbers && !missing) reply.mutate({ message: message.trim(), ...numbers });
  };
  const paid = operatorPaid(cost, profit), failed = problem || (reply.isError && reviewError(reply.error, "It wasn't sent. Try again."));
  return <div className="mr-fold"><div><form className="mr-open" ref={box} noValidate onSubmit={answer}>
    <CostBar cost={answering ? cost : item.cost} profit={answering ? profit : item.profitPercent} own={own} />
    {item.description && <p className="mr-about">{item.description}</p>}
    <Talk messages={item.messages} mine />
    {suggested && !answering && <section className="mr-suggest"><h3>Bro &amp; Bro suggests {money(theirs.cost)} cost, profit {theirs.profit}% of cost</h3><p>{own ? "That makes" : "You'd receive"} {money(operatorPaid(theirs.cost, theirs.profit))} for each one, instead of {money(operatorPaid(item.cost, item.profitPercent))}.</p>
      <button type="button" className="kh-btn kh-go" disabled={reply.isPending} onClick={() => reply.mutate({ cost: theirs.cost, profitPercent: theirs.profit })}>{reply.isPending ? "Sending…" : "Accept these"}</button></section>}
    {answering && <><Numbers cost={cost} profit={profit} onCost={value => { setProblem(""); setCost(value); }} onProfit={value => { setProblem(""); setProfit(value); }} />
      <label className="kh-field">Why these numbers?<textarea maxLength={1000} placeholder="Such as: we use basmati rice and 150 g of paneer" value={message} onChange={e => { setProblem(""); setMessage(e.target.value); }} /></label></>}
    {!answering && <p className="mr-hint">{!own && "For each one sold, after all deductions. Bro & Bro pays all other charges and fees. "}{item.status === "WAITING" && (onMenu(item) ? "It stays on sale with your earlier numbers until this is approved." : "It goes on the menu once it's approved.")}</p>}
    {failed && <p role="alert" className="mr-wrong">{failed}</p>}
    <div className="mr-acts">{answering ? <><button type="button" className="kh-btn" disabled={reply.isPending} onClick={() => { setProblem(""); setAnswering(false); }}>Back</button><button type="submit" className="kh-btn kh-go" disabled={reply.isPending}>{reply.isPending ? "Sending…" : paid === null ? "Send answer" : `Send answer, ${money(paid)}`}</button></>
      : <>{asked ? <button type="button" className={`kh-btn ${suggested ? "" : "kh-go"}`} disabled={reply.isPending} onClick={() => setAnswering(true)}><ChatCircleTextIcon weight="bold" />{suggested ? "Explain my numbers" : "Answer"}</button>
        : <button type="button" className="kh-btn" onClick={onAgain}><PencilSimpleIcon weight="bold" />{item.status === "WAITING" ? "Edit cost or profit" : item.status === "APPROVED" ? "Ask to change" : "Send again"}</button>}
        <button type="button" className="kh-btn mr-bin" disabled={reply.isPending} onClick={onDelete}><TrashIcon weight="bold" />Delete</button></>}</div>
  </form></div></div>;
}
Details.propTypes = { own: PropTypes.bool, item: PropTypes.object.isRequired, locationId: place, onAgain: PropTypes.func.isRequired, onDelete: PropTypes.func.isRequired };
