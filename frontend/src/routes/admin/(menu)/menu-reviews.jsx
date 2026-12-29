import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import PropTypes from "prop-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CaretRightIcon, EnvelopeSimpleIcon, ListIcon, MicrosoftExcelLogoIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { useSidebar } from "@/components/ui/sidebar";
import { CloseSheet, EmailSheet, ItemSheet, LiveSheet } from "@/components/menu-reviews/ReviewSheets";
import { dayText, isChanged, isOpen, money, numbersOf, priceOf, REVIEW_STATUS } from "@/lib/menuReviews";
import { ROLE } from "@/lib/roles";
import { getMenuReview, getMenuReviews } from "@/services/menu-review-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/partner-admin.css";
import "@/styles/menu-reviews.css";

export const Route = createFileRoute("/admin/(menu)/menu-reviews")({
  validateSearch: ({ review }) => (Number(review) > 0 ? { review: Number(review) } : {}),
  component: MenuReviewsPage,
});
function MenuReviewsPage() {
  const { review } = Route.useSearch();
  return <RoleGuard roles={[ROLE.SUPER_ADMIN]}>{review ? <Review key={review} id={review} /> : <Reviews />}</RoleGuard>;
}

/** A menu sheet and the price tag that hangs off it. */
const Art = () => <svg className="ps mr-art" viewBox="0 0 200 170" aria-hidden="true">
  <path d="M22 18a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v152H22z" fill="#fbf3ec" /><path d="M22 18a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v18H22z" fill="#0f6b50" /><path d="M36 20h48v6H36z" fill="#fff" opacity=".85" />
  {[50, 74, 98, 122, 146].map((y, n) => <g key={y}><path d={`M36 ${y}h${[46, 38, 52, 34, 44][n]}v6H36z`} fill="#c9a9b0" /><path d={`M108 ${y}h22v6h-22z`} fill={n === 1 ? "#d90f35" : "#0f6b50"} /></g>)}
  <g className="mr-tag"><path d="M116 77c14-10 26-8 34 4" fill="none" stroke="#f0c97a" strokeWidth="3" /><path d="m146 80 34 10 10 42-40 12-18-38z" fill="#f0c97a" /><circle cx="151" cy="91" r="4.5" fill="#4d0b1c" /><text x="163" y="127" textAnchor="middle" fontSize="25" fontWeight="700" fill="#4d0b1c" transform="rotate(-16 163 119)">₹</text></g>
</svg>;
const Failed = ({ what, retry }) => <p className="kh-empty" role="alert"><b>{what} couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={retry}>Try again</button></p>;
Failed.propTypes = { what: PropTypes.string.isRequired, retry: PropTypes.func.isRequired };
const things = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

function Reviews() {
  const { toggleSidebar } = useSidebar(), [status, setStatus] = useState("ALL");
  const saved = useQuery({ queryKey: ["menu-reviews"], queryFn: getMenuReviews }), all = saved.data || [];
  const count = key => all.filter(review => review.status === key).length, shown = all.filter(review => status === "ALL" || review.status === status), waiting = count("WAITING");
  return <main className="kh pa pa-screen mr">
    <section className="ptn-hero is-list">
      <div className="pa-bar"><button type="button" className="pa-glass pa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><h1>Menu price review</h1><p>{waiting ? `${things(waiting, "menu")} to check` : "Check operators' prices before they go live"}</p>
        <Link to="/admin/menu-bulk-upload" className="pa-gold"><UploadSimpleIcon weight="bold" />Upload</Link></div>
      <Art />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <Failed what="The menus" retry={() => saved.refetch()} />}
      {saved.isSuccess && !all.length && <p className="kh-empty"><b>No menus to check yet</b>When an operator uploads their Excel sheet, it shows up here. If they sent it to you, upload it yourself.</p>}
      {all.length > 0 && <>
        <div className="mr-filters" role="group" aria-label="Show">{["ALL", ...Object.keys(REVIEW_STATUS)].filter(key => key === "ALL" || key === status || count(key)).map(key => <button key={key} type="button" data-status={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{key === "ALL" ? "All" : REVIEW_STATUS[key].label}<b>{key === "ALL" ? all.length : count(key)}</b></button>)}</div>
        <ul className="mr-cards">{shown.map(review => <li key={review.id}><Link to="/admin/menu-reviews" search={{ review: review.id }} data-status={review.status}>
          <i><MicrosoftExcelLogoIcon weight="duotone" /></i>
          <span><b>{review.locationName}</b><small>{things(review.items, "item")}, sent {dayText(review.createdAt)}</small>{review.changes > 0 && <small className="mr-ours">{things(review.changes, "change")} suggested</small>}</span>
          <em>{REVIEW_STATUS[review.status].label}</em></Link></li>)}</ul>
        {!shown.length && <p className="kh-empty">No menus here.</p>}
      </>}
    </section>
  </main>;
}

function Review({ id }) {
  const queryClient = useQueryClient(), navigate = useNavigate(), [tab, setTab] = useState("ALL"), [search, setSearch] = useState(""), [sheet, setSheet] = useState(null); // { type: "item" | "email" | "live" | "close", item? }
  const saved = useQuery({ queryKey: ["menu-review", id], queryFn: () => getMenuReview(id) }), review = saved.data;
  const items = review?.items || [], changed = items.filter(isChanged), open = isOpen(review), find = search.trim().toLowerCase();
  const shown = (tab === "CHANGED" ? changed : items).filter(({ name, category }) => `${name} ${category}`.toLowerCase().includes(find)), groups = [...new Set(shown.map(({ category }) => category))];
  const done = message => {
    queryClient.invalidateQueries({ queryKey: ["menu-review", id] }); queryClient.invalidateQueries({ queryKey: ["menu-reviews"] });
    if (sheet?.type === "live") ["menu", "categories", "item-pricing"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
    setSheet(null); toast.success(message, { position: "top-center" }); // The buttons are at the bottom.
  };
  return <main className="kh pa pa-screen mr">
    <section className="ptn-hero">
      <div className="pa-bar"><button type="button" className="pa-glass" aria-label="All menus" onClick={() => navigate({ to: "/admin/menu-reviews" })}><ArrowLeftIcon weight="bold" /></button></div>
      <div className="ptn-hero-text">{review && <><em className="mr-status" data-status={review.status}>{REVIEW_STATUS[review.status].label}</em><h1>{review.locationName}</h1><p>{things(items.length, "item")}, {review.status === "SENT" ? `emailed ${dayText(review.sentAt)}` : `sent ${dayText(review.createdAt)}`}</p></>}</div>
      <Art />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <Failed what="This menu" retry={() => saved.refetch()} />}
      {review && <>
        {!review.terms.operatingModel && <p className="mr-warn">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no fees are counted in these prices.</p>}
        <div className="mr-filters" role="group" aria-label="Show">{[["ALL", "All", items.length], ["CHANGED", "Changed", changed.length]].map(([key, label, count]) => <button key={key} type="button" data-status={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}<b>{count}</b></button>)}</div>
        {items.length > 6 && <input type="search" className="pa-find" aria-label="Search items" placeholder="Item or category" value={search} onChange={e => setSearch(e.target.value)} />}
        {!shown.length && <p className="kh-empty">{find ? "No item matches that." : <><b>No changes yet</b>Tap an item to suggest a different cost, profit or price.</>}</p>}
        {groups.map(group => <section key={group} className="mr-group"><h2>{group}</h2><ul>{shown.filter(item => item.category === group).map(item => <Row key={item.id} item={item} terms={review.terms} onOpen={open ? () => setSheet({ type: "item", item }) : undefined} />)}</ul></section>)}
        {open && <><button type="button" className="kh-link mr-close" onClick={() => setSheet({ type: "close" })}>Close without changing the menu</button>
          <div className="mr-dock"><button type="button" className="kh-btn" disabled={!changed.length} onClick={() => setSheet({ type: "email" })}><EnvelopeSimpleIcon weight="bold" />{changed.length ? `Email ${things(changed.length, "change")}` : "No changes"}</button><button type="button" className="kh-btn kh-go" onClick={() => setSheet({ type: "live" })}>Put on menu</button></div></>}
      </>}
    </section>
    {sheet?.type === "item" && <ItemSheet review={review} item={sheet.item} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === "email" && <EmailSheet review={review} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === "live" && <LiveSheet review={review} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === "close" && <CloseSheet review={review} onDone={done} onClose={() => setSheet(null)} />}
  </main>;
}
Review.propTypes = { id: PropTypes.number.isRequired };

function Row({ item, terms, onOpen }) {
  const { cost, profit } = numbersOf(item), price = priceOf(item, terms), costMoved = cost !== Number(item.cost), profitMoved = profit !== Number(item.profitPercent);
  const inside = <><span className="mr-main"><b>{item.name}</b>
    <small>Cost {costMoved && <><s>{money(item.cost)}</s> </>}<strong data-ours={costMoved || undefined}>{money(cost)}</strong>, profit {profitMoved && <><s>{Number(item.profitPercent)}%</s> </>}<strong data-ours={profitMoved || undefined}>{profit}%</strong></small>
    {item.note && <small className="mr-ours">{item.note}</small>}</span>
    <span className="mr-price"><b>{price === null ? "No price" : money(price)}</b>{item.priceNow != null && <small>{Number(item.priceNow) === price ? "same as now" : `now ${money(item.priceNow)}`}</small>}</span></>;
  return <li>{onOpen ? <button type="button" onClick={onOpen}>{inside}<CaretRightIcon weight="bold" /></button> : <div>{inside}</div>}</li>;
}
Row.propTypes = { item: PropTypes.object.isRequired, terms: PropTypes.object.isRequired, onOpen: PropTypes.func };
