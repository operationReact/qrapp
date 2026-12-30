import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CaretRightIcon, CheckIcon, MicrosoftExcelLogoIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { ApproveAllSheet, DecideSheet } from "@/components/menu-reviews/DecideSheet";
import { Box, DeleteSheet, SelectButton, SelectDock, useDeletion } from "@/components/menu-reviews/DeleteItems";
import { MyItems } from "@/components/menu-reviews/MyItems";
import { Find, Hero, Status, Tabs, Veg } from "@/components/menu-reviews/ReviewParts";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { dayText, money, operatorPaid, priceOf, reviewError, reviewsAt, sheetStatus, sheetSummary, toDecide } from "@/lib/menuReviews";
import { isVendor, splitPrice, withShare } from "@/lib/itemPricing";
import { hasRole, ROLE } from "@/lib/roles";
import { approveItems, getMenuReview, getMenuReviews, MENU_REVIEW_KEYS } from "@/services/menu-review-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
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
  const [status, setStatus] = useState("ALL");
  const saved = useQuery({ queryKey: ["menu-reviews"], queryFn: getMenuReviews }), every = (saved.data || []).map(sheet => ({ ...sheet, status: sheetStatus(sheet) })), all = reviewsAt(every, locationId), elsewhere = toDecide(every) - toDecide(all);
  const shown = all.filter(sheet => status === "ALL" || sheet.status === status), waiting = toDecide(all);
  return <main className="kh mr">
    <Hero title={waiting ? `${things(waiting, "item")} to decide` : all.length ? "All decided" : "Menu price review"} note={waiting && all.length > 1 ? `In ${things(all.filter(sheet => sheet.waiting > 0).length, "menu")}` : "Nothing goes on a menu until you approve it"}>
      <Link to="/admin/menu-bulk-upload"><UploadSimpleIcon weight="bold" />Upload Excel</Link></Hero>
    {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
    {saved.isError && <Failed what="The menus" retry={() => saved.refetch()} />}
    {saved.isSuccess && !all.length && <p className="kh-empty"><b>{locationName ? `No menus from ${locationName}` : "No menus to check yet"}</b>When {locationName ? "it" : "a food court"} sends an item or an Excel sheet, it shows up here.{elsewhere > 0 && <small>{things(elsewhere, "item")} to decide at other locations. Choose All Locations above to see them.</small>}</p>}
    {all.length > 0 && <>
      <Tabs items={all} status={status} onPick={setStatus} />
      <ul className="mr-cards">{shown.map((sheet, n) => <li key={sheet.id} style={{ "--n": Math.min(n, 9) }}><Link to="/admin/menu-reviews" search={{ review: sheet.id }} data-status={sheet.status}>
        <i><MicrosoftExcelLogoIcon weight="duotone" /></i>
        <span><b>{sheet.locationName}</b><small>{things(sheet.items, "item")}, sent {dayText(sheet.createdAt)}</small><small className="mr-ours">{sheetSummary(sheet)}</small>
          <span className="mr-meter" aria-hidden="true">{[["APPROVED", sheet.approved], ["REJECTED", sheet.rejected], ["ASKED", sheet.asked], ["WAITING", sheet.waiting]].map(([key, count]) => count > 0 && <i key={key} data-status={key} style={{ flexGrow: count }} />)}</span></span>
        <CaretRightIcon weight="bold" /></Link></li>)}</ul>
      {!shown.length && <p className="kh-empty">No menus here.</p>}
    </>}
  </main>;
}
Reviews.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), locationName: PropTypes.string };

function Review({ id }) {
  const { activeLocation } = useActiveLocation(), chosen = activeLocation?.id ?? null, before = useRef(chosen);
  const queryClient = useQueryClient(), navigate = useNavigate(), [tab, setTab] = useState(null), [search, setSearch] = useState(""), [sheet, setSheet] = useState(null); // an item's id, or "all"
  const saved = useQuery({ queryKey: ["menu-review", id], queryFn: () => getMenuReview(id) }), review = saved.data, deletion = useDeletion(review?.locationId), { choosing } = deletion;
  const items = review?.items || [], waiting = items.filter(item => item.status === "WAITING"), ready = waiting.filter(item => priceOf(item, review.terms) !== null), find = search.trim().toLowerCase(), done = items.length - waiting.length;
  const status = tab ?? (waiting.length ? "WAITING" : "ALL"); // Opens on what is left to do.
  const shown = items.filter(item => (status === "ALL" || item.status === status) && `${item.name} ${item.category}`.toLowerCase().includes(find)), groups = [...new Set(shown.map(({ category }) => category))], item = items.find(row => row.id === sheet), place = new Map(shown.map((row, n) => [row.id, n]));
  // Choosing another location leaves this menu. A link straight to a menu still opens it, whichever location was chosen before.
  useEffect(() => { if (before.current !== null && chosen !== before.current) navigate({ to: "/admin/menu-reviews" }); before.current = chosen; }, [chosen, navigate]);
  const refresh = () => MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
  const finish = message => { refresh(); setSheet(null); toast.success(message, { position: "top-center" }); }; // The buttons are at the bottom.
  const quick = useMutation({ mutationFn: row => approveItems(id, [{ id: row.id, sellingPrice: null }]), onSuccess: (_, row) => { refresh(); toast.success(`${row.name} is on the menu`, { position: "top-center" }); }, onError: error => { refresh(); toast.error(reviewError(error, "It wasn't approved. Try again."), { position: "top-center" }); } });
  return <main className="kh mr">
    <div className="mr-top"><button type="button" className="mr-back" aria-label="All menus" onClick={() => navigate({ to: "/admin/menu-reviews" })}><ArrowLeftIcon weight="bold" /></button>
      <div>{review && <><h1>{review.locationName}</h1><p>{isVendor(review.terms) ? `Run by ${review.terms.operatorName}, sent` : "Sent"} {dayText(review.createdAt)}</p></>}</div>{items.length > 0 && <SelectButton deletion={deletion} />}</div>
    {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
    {saved.isError && <p className="kh-empty" role="alert"><b>{reviewError(saved.error, "This menu couldn't be loaded")}</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
    {review && !items.length && <p className="kh-empty"><b>Nothing left here</b>These items were deleted or sent again. <button type="button" className="kh-link" onClick={() => navigate({ to: "/admin/menu-reviews" })}>See all menus</button></p>}
    {items.length > 0 && <>
      <Hero title={waiting.length ? `${waiting.length} to decide` : "All decided"} note={waiting.length ? "Tap an item for its price, or tick it to approve" : `${things(items.length, "item")} answered`} done={done} total={items.length} />
      {!review.terms.operatingModel && <p className="mr-warn">Choose self-operated or vendor operated for this location in Food Court Operators, Locations. Until then, no fees are counted in these prices.</p>}
      <Tabs items={items} status={status} first="WAITING" onPick={setTab} />
      {items.length > 6 && <Find value={search} onChange={setSearch} />}
      {!shown.length && <p className="kh-empty">{find ? "No item matches that." : "No item here."}</p>}
      {groups.map(group => <section key={group} className="mr-group"><h2>{group}</h2><ul>{shown.filter(({ category }) => category === group).map(row => <Row key={row.id} n={place.get(row.id)} item={row} terms={review.terms} deletion={deletion} busy={quick.isPending} onOpen={() => setSheet(row.id)} onApprove={() => quick.mutate(row)} />)}</ul></section>)}
      {choosing ? <SelectDock deletion={deletion} shown={shown} /> : ready.length > 0 && <div className="mr-dock"><button type="button" className="kh-btn kh-go" disabled={quick.isPending} onClick={() => setSheet("all")}><CheckIcon weight="bold" />Approve {ready.length === items.length ? `all ${ready.length}` : `the ${ready.length} to decide`}</button></div>}
    </>}
    {item && <DecideSheet key={item.id} review={review} item={item} onDone={finish} onDelete={row => { setSheet(null); deletion.ask([row]); }} onClose={() => setSheet(null)} />}
    {sheet === "all" && <ApproveAllSheet review={review} items={ready} onDone={finish} onClose={() => setSheet(null)} />}
    <DeleteSheet deletion={deletion} them={review && isVendor(review.terms) ? "the operator" : "the food court's admin"} />
  </main>;
}
Review.propTypes = { id: PropTypes.number.isRequired };

function Row({ item, terms, deletion, n, busy, onOpen, onApprove }) {
  const { choosing, picked } = deletion, on = choosing && picked.includes(item.id), approved = item.status === "APPROVED", price = approved && item.priceNow != null ? Number(item.priceNow) : priceOf(item, terms), said = item.messages.at(-1);
  const vendor = isVendor(terms), split = price === null ? null : splitPrice(price, item.cost, item.gstRate, withShare(terms, item.sharePercent), item.profitPercent), paid = money(operatorPaid(item.cost, item.profitPercent));
  return <li data-gone={deletion.isGone(item.id) || undefined} style={{ "--n": Math.min(n, 9) }}><button type="button" className="mr-row" {...(choosing && { "aria-pressed": on })} onClick={() => (choosing ? deletion.pick(item.id) : onOpen())}>
    {choosing && <Box on={on} />}<Veg is={item.isVeg} /><span className="mr-main"><b>{item.name}</b>
      <small>{vendor ? <>Operator {paid}{split && <>, us <strong data-loss={split.broEarns < 0 || undefined}>{split.broEarns < 0 && "−"}{money(Math.abs(split.broEarns))}</strong></>}{item.sharePercent != null && ` at ${Number(item.sharePercent)}%`}</> : <>Cost + profit {paid}</>}</small>
      {item.status !== "WAITING" && <Status item={item} />}{said?.fromOperator && item.status === "WAITING" && said.body && <small className="mr-ours">“{said.body}”</small>}</span>
    <span className="mr-sum"><b>{price === null ? "No price" : money(price)}</b>{!approved && item.priceNow != null && <small>{Number(item.priceNow) === price ? "same as now" : `now ${money(item.priceNow)}`}</small>}</span></button>
    {!choosing && item.status === "WAITING" && price !== null && <button type="button" className="mr-tick" aria-label={`Approve ${item.name} at ${money(price)}`} disabled={busy} onClick={onApprove}><CheckIcon weight="bold" /></button>}</li>;
}
Row.propTypes = { item: PropTypes.object.isRequired, terms: PropTypes.object.isRequired, deletion: PropTypes.object.isRequired, n: PropTypes.number, busy: PropTypes.bool, onOpen: PropTypes.func.isRequired, onApprove: PropTypes.func.isRequired };
