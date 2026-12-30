import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PencilSimpleIcon, PlusIcon, TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { money, onMenu, operatorPaid, readNumbers, reviewError, statusText } from "@/lib/menuReviews";
import { getMyMenuItems, MENU_REVIEW_KEYS, replyAboutItem, sendItemsForApproval } from "@/services/menu-review-service";
import { Box, DeleteSheet, Line, SelectDock, useDeletion } from "./DeleteItems";
import { CostBar, Head, Numbers, Tabs, Talk, Upload, Veg } from "./ReviewParts";
import { RequestSheet } from "./RequestSheet";

const RANK = { ASKED: 0, WAITING: 1, REJECTED: 2, APPROVED: 3 }, place = PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired;

/** The operator's side: every item they sent, where it is, and what they are paid for it. */
export function MyItems({ locationId, own, adding, onAdding }) {
  const [status, setStatus] = useState("ALL"), [search, setSearch] = useState(""), [opened, setOpened] = useState(null), deletion = useDeletion(locationId), { choosing } = deletion;
  const saved = useQuery({ queryKey: ["my-menu-items", locationId], queryFn: () => getMyMenuItems(locationId) }), items = saved.data || [];
  const find = search.trim().toLowerCase();
  const shown = items.filter(item => (status === "ALL" || item.status === status) && `${item.name} ${item.category}`.toLowerCase().includes(find)).sort((a, b) => RANK[a.status] - RANK[b.status]);
  const groups = [...new Set(shown.map(item => statusText(item, true)))].map(name => ({ name, rows: shown.filter(item => statusText(item, true) === name) })), order = new Map(groups.flatMap(({ rows }) => rows).map((row, n) => [row.id, n]));
  return <main className="kh mr">
    <Head title="Menu Price Review" actions={<><Upload /><button type="button" className="mr-ib" aria-label="Add item" title="Add item" onClick={() => onAdding(true)}><PlusIcon weight="bold" /></button></>}>
      {items.length > 0 && <Tabs items={items} status={status} theirs onPick={key => { setStatus(key); setOpened(null); }} />}</Head>
    {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
    {saved.isError && <p className="kh-empty" role="alert"><b>Your items couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
    {saved.isSuccess && !items.length && <div className="kh-empty"><b>Nothing sent yet</b>Add one item, or upload your whole menu from Excel. Each item goes on the menu once Bro &amp; Bro approves it.
      <div className="mr-start"><button type="button" className="kh-btn kh-go" onClick={() => onAdding(true)}><PlusIcon weight="bold" />Add item</button><Link to="/admin/menu-bulk-upload" className="kh-btn"><UploadSimpleIcon weight="bold" />Upload Excel</Link></div></div>}
    {items.length > 0 && <>
      <Line search={search} onSearch={setSearch} deletion={deletion} sums={own ? "Cost + profit" : "You receive"} />
      {!shown.length && <p className="kh-empty">{find ? "No item matches that." : "No item here."}</p>}
      {groups.map(({ name, rows }) => <section key={name} className="mr-group"><h2 data-status={rows[0].status} data-side="theirs"><i aria-hidden="true" />{name}</h2><ul>{rows.map(row => { const open = !choosing && opened === row.id; return <li key={row.id} data-open={open || undefined} data-gone={deletion.isGone(row.id) || undefined} style={{ "--n": Math.min(order.get(row.id), 14) }}>
        <button type="button" className="mr-row" {...(choosing ? { "aria-pressed": deletion.picked.includes(row.id) } : { "aria-expanded": open })} onClick={() => (choosing ? deletion.pick(row.id) : setOpened(open ? null : row.id))}>
          {choosing && <Box on={deletion.picked.includes(row.id)} />}<Veg is={row.isVeg} /><span className="mr-main"><b>{row.name}</b><small>{money(row.cost)} cost + {Number(row.profitPercent)}% profit</small></span>
          <b className="mr-sum">{money(operatorPaid(row.cost, row.profitPercent))}</b></button>
        {open && <Details item={row} own={own} locationId={locationId} onDone={() => setOpened(null)} onDelete={() => deletion.ask([row])} />}</li>; })}</ul></section>)}
      {choosing && <SelectDock deletion={deletion} shown={shown} />}
    </>}
    {adding && <RequestSheet own={own} locationId={locationId} onClose={() => onAdding(false)} />}
    <DeleteSheet deletion={deletion} them="Bro & Bro" />
  </main>;
}
MyItems.propTypes = { own: PropTypes.bool, locationId: place, adding: PropTypes.bool, onAdding: PropTypes.func.isRequired };

// What each kind of change needs. An answer goes back to the same request; anything else is sent as a request of its own.
const EDIT = {
  ASKED: { open: "Answer", why: "Why these numbers?", missing: "Write your answer.", hint: "Such as: we use basmati rice and 150 g of paneer" },
  WAITING: { open: "Edit" },
  APPROVED: { open: "Ask to change", why: "Why did it change?", missing: "Tell us why the numbers changed.", hint: "Such as: chicken went up by ₹40 a kilo" },
  REJECTED: { open: "Send again", why: "Why did it change?", missing: "Tell us why the numbers changed.", hint: "Such as: we now use a smaller portion" },
};
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What opens under an item: its numbers, what was said, and everything that can be done with it. */
function Details({ item, own, locationId, onDone, onDelete }) {
  const queryClient = useQueryClient(), box = useRef(null), asked = item.status === "ASKED", suggested = asked && (item.suggestedCost != null || item.suggestedProfitPercent != null), edit = EDIT[item.status];
  const theirs = { cost: Number(item.suggestedCost ?? item.cost), profit: Number(item.suggestedProfitPercent ?? item.profitPercent) };
  const [editing, setEditing] = useState(false), [cost, setCost] = useState(String(Number(item.cost))), [profit, setProfit] = useState(String(Number(item.profitPercent))), [message, setMessage] = useState(""), [problem, setProblem] = useState("");
  const send = useMutation({
    mutationFn: ({ note, ...numbers }) => (asked ? replyAboutItem(item.id, { locationId, ...(note && { message: note }), ...numbers })
      : sendItemsForApproval({ locationId, fileName: "Price change", note, rows: [{ name: item.name, categoryName: item.category, description: item.description, isVeg: item.isVeg, ...numbers }] })),
    onSuccess: result => { MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); toast.success(result?.items === 0 ? "Request taken back. Your approved numbers stay." : "Sent to Bro & Bro", { position: "top-center" }); onDone(); },
  });
  useEffect(() => { const wait = setTimeout(() => { const card = box.current?.closest("li"); card?.scrollIntoView({ block: card.offsetHeight > window.innerHeight - 220 ? "start" : "nearest", behavior: still() ? "auto" : "smooth" }); }, still() ? 0 : 280); return () => clearTimeout(wait); }, [editing]);
  const submit = event => {
    event.preventDefault();
    const { numbers, problem: wrong } = readNumbers(cost, profit), missing = edit.why && !message.trim() && edit.missing;
    setProblem(wrong || missing || "");
    if (numbers && !missing) send.mutate({ note: message.trim(), ...numbers });
  };
  const paid = operatorPaid(cost, profit), failed = problem || (send.isError && reviewError(send.error, "It wasn't sent. Try again.")), change = set => value => { setProblem(""); set(value); };
  return <div className="mr-fold"><div><form className="mr-open" ref={box} noValidate onSubmit={submit}>
    {editing ? <Numbers cost={cost} profit={profit} onCost={change(setCost)} onProfit={change(setProfit)} /> : <CostBar cost={item.cost} profit={item.profitPercent} own={own} />}
    {!editing && item.description && <p className="mr-about">{item.description}</p>}
    <Talk messages={item.messages} mine />
    {suggested && !editing && <p className="mr-suggest"><b>Bro &amp; Bro suggests {money(theirs.cost)} cost + {theirs.profit}% profit.</b> {own ? "That makes" : "You'd receive"} {money(operatorPaid(theirs.cost, theirs.profit))} for each one, instead of {money(operatorPaid(item.cost, item.profitPercent))}.</p>}
    {editing && edit.why && <label className="kh-field">{edit.why}<textarea rows={2} maxLength={1000} placeholder={edit.hint} value={message} onChange={e => change(setMessage)(e.target.value)} /></label>}
    <p className="mr-hint">{!own && "For each one sold, after all deductions."}{item.status !== "ASKED" && onMenu(item) && (editing || item.status === "WAITING") && " It stays on sale with your approved numbers until this is approved."}</p>
    {failed && <p role="alert" className="mr-wrong">{failed}</p>}
    <div className="mr-acts">{editing ? <><button type="submit" className="kh-btn kh-go" disabled={send.isPending}>{send.isPending ? "Sending…" : `Send${paid === null ? "" : ` ${money(paid)}`}`}</button><button type="button" className="kh-btn" disabled={send.isPending} onClick={() => { setProblem(""); setEditing(false); }}>Back</button></>
      : <>{suggested && <button type="button" className="kh-btn kh-go" disabled={send.isPending} onClick={() => send.mutate({ cost: theirs.cost, profitPercent: theirs.profit })}>{send.isPending ? "Sending…" : `Accept ${money(operatorPaid(theirs.cost, theirs.profit))}`}</button>}
        <button type="button" className={`kh-btn ${asked && !suggested ? "kh-go" : ""}`} disabled={send.isPending} onClick={() => setEditing(true)}><PencilSimpleIcon weight="bold" />{edit.open}</button></>}
      <button type="button" className="kh-btn mr-bin" aria-label="Delete" disabled={send.isPending} onClick={onDelete}><TrashIcon weight="bold" /></button></div>
  </form></div></div>;
}
Details.propTypes = { own: PropTypes.bool, item: PropTypes.object.isRequired, locationId: place, onDone: PropTypes.func.isRequired, onDelete: PropTypes.func.isRequired };
