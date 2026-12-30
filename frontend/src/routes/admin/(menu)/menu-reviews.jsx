import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CaretRightIcon, ListIcon, MicrosoftExcelLogoIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { useSidebar } from "@/components/ui/sidebar";
import { Art } from "@/components/menu-reviews/Art";
import { ApproveAllSheet, DecideSheet } from "@/components/menu-reviews/DecideSheet";
import { MyItems } from "@/components/menu-reviews/MyItems";
import { Status } from "@/components/menu-reviews/ReviewParts";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { dayText, ITEM_STATUS, money, operatorPaid, priceOf, reviewError, reviewsAt, sheetStatus, sheetSummary, toDecide } from "@/lib/menuReviews";
import { isVendor } from "@/lib/itemPricing";
import { hasRole, ROLE } from "@/lib/roles";
import { getMenuReview, getMenuReviews, MENU_REVIEW_KEYS } from "@/services/menu-review-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/partner-admin.css";
import "@/styles/menu-reviews.css";

export const Route = createFileRoute("/admin/(menu)/menu-reviews")({
  validateSearch: ({ review, add }) => ({ ...(Number(review) > 0 ? { review: Number(review) } : {}), ...(add ? { add: true } : {}) }),
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER]}><MenuReviewsPage /></RoleGuard>,
});
/** A super admin decides here. The admin of a food court, who may be its operator, sends items and answers here. */
function MenuReviewsPage() {
  const { review, add } = Route.useSearch(), { user } = useAuth(), { activeLocation, activeLocationId, isLoading } = useActiveLocation(), navigate = useNavigate();
  const ours = hasRole(user, ROLE.SUPER_ADMIN) || user?.isSuperUser, pricing = useItemPricing(ours ? null : activeLocationId);
  if (ours && !review && !activeLocation && isLoading) return <p className="p-6" role="status">Loading…</p>; // Never another location's menus first.
  if (ours) return review ? <Review key={review} id={review} /> : <Reviews key={activeLocationId ?? "all"} locationId={activeLocationId} locationName={activeLocationId ? activeLocation?.name : null} />;
  if (!activeLocationId) return <p className="p-6">Choose your food court first.</p>;
  if (pricing.isError) return <p className="p-6" role="alert">This page couldn&apos;t be loaded. Refresh to try again.</p>;
  if (!pricing.isSuccess) return <p className="p-6" role="status">Loading…</p>;
  return <MyItems key={activeLocationId} own={!pricing.operatorView} locationId={activeLocationId} adding={add} onAdding={on => navigate({ to: "/admin/menu-reviews", search: on ? { add: true } : {}, replace: true })} />;
}

const Failed = ({ what, retry }) => <p className="kh-empty" role="alert"><b>{what} couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={retry}>Try again</button></p>;
Failed.propTypes = { what: PropTypes.string.isRequired, retry: PropTypes.func.isRequired };
const things = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** The menus of the chosen food court, or of every one when All Locations is chosen. */
function Reviews({ locationId, locationName }) {
  const { toggleSidebar } = useSidebar(), [status, setStatus] = useState("ALL");
  const saved = useQuery({ queryKey: ["menu-reviews"], queryFn: getMenuReviews }), every = (saved.data || []).map(sheet => ({ ...sheet, status: sheetStatus(sheet) })), all = reviewsAt(every, locationId), elsewhere = toDecide(every) - toDecide(all);
  const count = key => all.filter(sheet => sheet.status === key).length, shown = all.filter(sheet => status === "ALL" || sheet.status === status), waiting = toDecide(all);
  return <main className="kh pa pa-screen mr">
    <section className="ptn-hero is-list">
      <div className="pa-bar"><button type="button" className="pa-glass pa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><h1>Menu price review</h1><p>{waiting ? `${things(waiting, "item")} to decide` : "Nothing goes on a menu until you approve it"}</p>
        <Link to="/admin/menu-bulk-upload" className="pa-gold"><UploadSimpleIcon weight="bold" />Upload</Link></div>
      <Art />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <Failed what="The menus" retry={() => saved.refetch()} />}
      {saved.isSuccess && !all.length && <p className="kh-empty"><b>{locationName ? `No menus from ${locationName}` : "No menus to check yet"}</b>When {locationName ? "it" : "a food court"} sends an item or an Excel sheet, it shows up here.{elsewhere > 0 && <small>{things(elsewhere, "item")} to decide at other locations. Choose All Locations above to see them.</small>}</p>}
      {all.length > 0 && <>
        <div className="mr-filters" role="group" aria-label="Show">{["ALL", ...Object.keys(ITEM_STATUS)].filter(key => key === "ALL" || key === status || count(key)).map(key => <button key={key} type="button" data-status={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{key === "ALL" ? "All" : ITEM_STATUS[key].ours}<b>{key === "ALL" ? all.length : count(key)}</b></button>)}</div>
        <ul className="mr-cards">{shown.map(sheet => <li key={sheet.id}><Link to="/admin/menu-reviews" search={{ review: sheet.id }} data-status={sheet.status}>
          <i><MicrosoftExcelLogoIcon weight="duotone" /></i>
          <span><b>{sheet.locationName}</b><small>{things(sheet.items, "item")}, sent {dayText(sheet.createdAt)}</small><small className="mr-ours">{sheetSummary(sheet)}</small></span>
          <CaretRightIcon weight="bold" /></Link></li>)}</ul>
        {!shown.length && <p className="kh-empty">No menus here.</p>}
      </>}
    </section>
  </main>;
}
Reviews.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), locationName: PropTypes.string };

function Review({ id }) {
  const { activeLocation } = useActiveLocation(), chosen = activeLocation?.id ?? null, before = useRef(chosen);
  const queryClient = useQueryClient(), navigate = useNavigate(), [tab, setTab] = useState("ALL"), [search, setSearch] = useState(""), [sheet, setSheet] = useState(null); // an item's id, or "all"
  const saved = useQuery({ queryKey: ["menu-review", id], queryFn: () => getMenuReview(id) }), review = saved.data;
  const items = review?.items || [], waiting = items.filter(item => item.status === "WAITING"), ready = waiting.filter(item => priceOf(item, review.terms) !== null), find = search.trim().toLowerCase();
  const count = key => items.filter(item => item.status === key).length;
  const shown = items.filter(item => (tab === "ALL" || item.status === tab) && `${item.name} ${item.category}`.toLowerCase().includes(find)), groups = [...new Set(shown.map(({ category }) => category))], item = items.find(row => row.id === sheet);
  // Choosing another location leaves this menu. A link straight to a menu still opens it, whichever location was chosen before.
  useEffect(() => { if (before.current !== null && chosen !== before.current) navigate({ to: "/admin/menu-reviews" }); before.current = chosen; }, [chosen, navigate]);
  const done = message => { MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); setSheet(null); toast.success(message, { position: "top-center" }); }; // The buttons are at the bottom.
  return <main className="kh pa pa-screen mr">
    <section className="ptn-hero">
      <div className="pa-bar"><button type="button" className="pa-glass" aria-label="All menus" onClick={() => navigate({ to: "/admin/menu-reviews" })}><ArrowLeftIcon weight="bold" /></button></div>
      <div className="ptn-hero-text">{review && <><h1>{review.locationName}</h1><p>{things(items.length, "item")}, sent {dayText(review.createdAt)}</p></>}</div>
      <Art />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <p className="kh-empty" role="alert"><b>{reviewError(saved.error, "This menu couldn't be loaded")}</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
      {review && <>
        {!review.terms.operatingModel && <p className="mr-warn">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no fees are counted in these prices.</p>}
        <div className="mr-filters" role="group" aria-label="Show">{["ALL", ...Object.keys(ITEM_STATUS)].filter(key => key === "ALL" || key === tab || count(key)).map(key => <button key={key} type="button" data-status={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{key === "ALL" ? "All" : ITEM_STATUS[key].ours}<b>{key === "ALL" ? items.length : count(key)}</b></button>)}</div>
        {items.length > 6 && <input type="search" className="pa-find" aria-label="Search items" placeholder="Item or category" value={search} onChange={e => setSearch(e.target.value)} />}
        {!shown.length && <p className="kh-empty">{items.length ? "No item here." : "These items were sent again. Open their newer sheet."}</p>}
        {groups.map(group => <section key={group} className="mr-group"><h2>{group}</h2><ul>{shown.filter(({ category }) => category === group).map(row => <Row key={row.id} item={row} terms={review.terms} onOpen={() => setSheet(row.id)} />)}</ul></section>)}
        {ready.length > 0 && <div className="mr-dock is-one"><button type="button" className="kh-btn kh-go" onClick={() => setSheet("all")}>Approve {ready.length === items.length ? `all ${ready.length}` : `the ${ready.length} to decide`}</button></div>}
      </>}
    </section>
    {item && <DecideSheet key={item.id} review={review} item={item} onDone={done} onClose={() => setSheet(null)} />}
    {sheet === "all" && <ApproveAllSheet review={review} items={ready} onDone={done} onClose={() => setSheet(null)} />}
  </main>;
}
Review.propTypes = { id: PropTypes.number.isRequired };

function Row({ item, terms, onOpen }) {
  const approved = item.status === "APPROVED", price = approved && item.priceNow != null ? Number(item.priceNow) : priceOf(item, terms), said = item.messages.at(-1);
  return <li><button type="button" onClick={onOpen}>
    <span className="mr-main"><b>{item.name}</b><small>Cost <strong>{money(item.cost)}</strong>, profit <strong>{Number(item.profitPercent)}%</strong> of cost, {isVendor(terms) ? "operator gets" : "together"} <strong>{money(operatorPaid(item.cost, item.profitPercent))}</strong>{item.sharePercent != null && <>, our share <strong>{Number(item.sharePercent)}%</strong></>}</small>
      <span className="mr-line"><Status of={item.status} />{said?.fromOperator && item.status === "WAITING" && said.body && <small className="mr-ours">{said.body}</small>}</span></span>
    <span className="mr-price"><b>{price === null ? "No price" : money(price)}</b>{!approved && item.priceNow != null && <small>{Number(item.priceNow) === price ? "same as now" : `now ${money(item.priceNow)}`}</small>}</span><CaretRightIcon weight="bold" /></button></li>;
}
Row.propTypes = { item: PropTypes.object.isRequired, terms: PropTypes.object.isRequired, onOpen: PropTypes.func.isRequired };
