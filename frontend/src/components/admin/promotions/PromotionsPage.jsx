import { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { SectionLocationSelector } from "@/components/SectionLocationSelector";
import PromotionForm from "@/components/admin/PromotionForm";
import { Switch } from "@/components/ui/switch";
import { createPromotion, deletePromotion, togglePromotionStatus, updatePromotion } from "@/services/promotion-service";
import { promotionResultsOptions, promotionsOptions } from "@/query/options/promotions";
import { businessNow, rewardText } from "@/lib/promotionForm";
import { GOALS, STATUSES, dateText, goalDraft, goalFact, goalOf, isPersonal, promoStatus, shortTerms, timeText } from "@/lib/promotions";
import { rupees } from "@/lib/expenseBills";
import { GOAL_ICONS } from "./goalLook";
import Milestones from "./Milestones";
import PromotionDetail from "./PromotionDetail";
import "@/styles/expense-khata.css";
import "@/styles/promotions.css";

const VIEWS = [["offers", "Offers"], ["milestones", "Milestones"], ["orders", "Orders"]];
const reason = (e, fallback) => e?.response?.data?.error || (e?.response ? fallback : "No connection. Please try again.");

/** Offers, spending milestones and the orders that used them. /admin/milestones opens it on its own tab. */
export default function PromotionsPage({ start = "offers" }) {
  const navigate = useNavigate(), { pathname } = useLocation(), queryClient = useQueryClient();
  const { setUser: setAdmin } = useAuth();
  const { activeLocationId, availableLocations = [] } = useActiveLocation();
  const [view, setView] = useState(start), [status, setStatus] = useState("all");
  const [editing, setEditing] = useState(null), [openId, setOpenId] = useState(null);

  const { data: promotions = [], isLoading, error, refetch } = useQuery(promotionsOptions(activeLocationId));
  const { data: results, isError: noResults } = useQuery(promotionResultsOptions(activeLocationId));
  const now = businessNow();

  useEffect(() => {
    if ([401, 403].includes(error?.response?.status)) {
      setAdmin(null);
      navigate({ to: "/login", replace: true, state: { from: pathname } });
    }
  }, [error, navigate, setAdmin, pathname]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["promotions"] });
  const saving = useMutation({ mutationFn: ({ id, data }) => id ? updatePromotion(id, data) : createPromotion(data), onSuccess: refresh });
  const switching = useMutation({ mutationFn: togglePromotionStatus, onSuccess: refresh, onError: e => toast.error(reason(e, "That didn't change. Please try again.")) });
  // The form stays open with the reason when saving fails, so nothing typed is lost.
  const save = async data => {
    const id = editing?.promotion?.id;
    try { await saving.mutateAsync({ id, data }); } catch (e) { return reason(e, "The promotion wasn't saved. Please try again."); }
    toast.success(id ? "Changes saved" : "Promotion created");
    setEditing(null);
    return undefined;
  };
  const remove = async id => {
    try { await deletePromotion(id); } catch (e) { return reason(e, "The promotion wasn't deleted. Please try again."); }
    toast.success("Promotion deleted");
    setOpenId(null);
    refresh();
    return undefined;
  };

  const offers = useMemo(() => promotions.filter(p => !isPersonal(p)), [promotions]);
  const shown = status === "all" ? offers : offers.filter(p => promoStatus(p, now) === status);
  const countOf = s => offers.filter(p => promoStatus(p, now) === s).length;
  const used = useMemo(() => new Map((results?.offers || []).map(o => [o.promotionId, o])), [results]);
  const open = promotions.find(p => p.id === openId);
  const placeName = id => availableLocations.find(l => String(l.id) === String(id))?.name || `Food court ${id}`;
  const create = goal => setEditing({ draft: { ...goalDraft(goal, results), scopes: activeLocationId ? [{ scopeType: "RESTAURANT", scopeId: String(activeLocationId) }] : [] } });

  return <div className="kh pm">
    <h1 className="sr-only">Promotions</h1>
    <SectionLocationSelector className="pm-place" />
    {view !== "milestones" && <Results results={results} failed={noResults} />}
    <div className="kh-tabs" role="tablist" aria-label="Promotions">
      {VIEWS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}>{name}</button>)}
    </div>

    {view === "offers" && <>
      <section>
        <h2 className="kh-h">What do you want to do?</h2>
        <ul className={`pm-goals ${offers.length ? "pm-swipe" : ""}`}>{GOALS.map(goal => {
          const Icon = GOAL_ICONS[goal.id], live = offers.filter(p => goalOf(p) === goal.id && promoStatus(p, now) === "live").length;
          return <li key={goal.id}><button type="button" data-goal={goal.id} onClick={() => create(goal.id)}>
            <i><Icon weight="fill" /></i>{live > 0 && <em>{live} live</em>}
            <b>{goal.name}</b><span>{goalFact(goal.id, results) || goal.about}</span>
          </button></li>;
        })}</ul>
      </section>

      <section>
        <div className="pm-head"><h2 className="kh-h">Your offers</h2><button type="button" className="kh-btn pm-new" onClick={() => create()}><PlusIcon weight="bold" />New offer</button></div>
        {offers.length > 0 && <div className="pm-filters" role="group" aria-label="Show offers">
          <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>All <b>{offers.length}</b></button>
          {STATUSES.map(([id, name]) => <button key={id} type="button" data-status={id} aria-pressed={status === id} onClick={() => setStatus(id)}><i />{name} <b>{countOf(id)}</b></button>)}
        </div>}
        {isLoading ? <div className="pm-list" aria-label="Loading offers">{[0, 1, 2].map(n => <div key={n} className="pm-wait" />)}</div>
          : error ? <div className="kh-empty"><b>Your offers didn't load</b><button type="button" className="kh-link" onClick={() => refetch()}>Try again</button></div>
          : !offers.length ? <div className="kh-empty"><b>No offers yet</b>Pick a goal above. The offer is filled in for you to check and change.</div>
          : !shown.length ? <div className="kh-empty">No offers here. <button type="button" className="kh-link" onClick={() => setStatus("all")}>Show all</button></div>
          : <ul className="pm-list">{shown.map(p => <OfferCard key={p.id} promo={p} now={now} result={used.get(p.id)} onOpen={() => setOpenId(p.id)} onSwitch={() => switching.mutate(p.id)} busy={switching.isPending && switching.variables === p.id} />)}</ul>}
      </section>
    </>}

    {view === "milestones" && <Milestones rewards={results?.rewards} failed={noResults} promotions={promotions} now={now} onOpen={setOpenId} />}
    {view === "orders" && <Uses uses={results?.uses} failed={noResults} now={now} onOpen={setOpenId} manyPlaces={!activeLocationId} />}

    {open && !editing && <PromotionDetail promo={open} now={now} result={used.get(open.id)} reward={results?.rewards.find(r => r.promotionId === open.id)} uses={(results?.uses || []).filter(u => u.promotionId === open.id)} placeName={placeName}
      onClose={() => setOpenId(null)} onEdit={() => setEditing({ promotion: open })} onSwitch={() => switching.mutate(open.id)} onDelete={() => remove(open.id)} busy={switching.isPending} />}
    {editing && <PromotionForm key={editing.promotion?.id ?? "new"} promotion={editing.promotion} draft={editing.draft} locations={availableLocations} onSave={save} onClose={() => setEditing(null)} />}
  </div>;
}
PromotionsPage.propTypes = { start: PropTypes.string };

function Results({ results, failed }) {
  if (!results) return failed ? <p className="pm-results pm-none">Results from your orders didn't load. Your offers below still work.</p> : <div className="pm-results pm-none" aria-label="Loading results" />;
  const { days, orders: o } = results, share = o.sales > 0 ? Math.round(o.offerSales / o.sales * 100) : 0;
  return <section className="pm-results" aria-label={`Results, last ${days} days`}>
    <p className="pm-when">Last {days} days</p>
    {o.withOffer > 0 ? <>
      <p className="pm-big">{rupees(Math.round(o.offerSales))}</p>
      <p className="pm-say">paid on orders that used an offer</p>
      <div className="pm-bar" role="img" aria-label={`${share}% of all sales`}><i style={{ width: `${Math.max(share, 2)}%` }} /></div>
      <p className="pm-share">{share}% of your {rupees(Math.round(o.sales))} sales</p>
    </> : <p className="pm-say pm-lone">{o.count ? `None of your ${o.count.toLocaleString("en-IN")} orders used an offer.` : "No orders yet."}</p>}
    <dl><div><dt>Orders with an offer</dt><dd>{o.withOffer.toLocaleString("en-IN")} <small>of {o.count.toLocaleString("en-IN")}</small></dd></div><div><dt>Discount you gave</dt><dd>{rupees(o.given)}</dd></div>
      <div><dt>Paid per ₹1 given</dt><dd>{o.given > 0 ? rupees(Math.round(o.offerSales / o.given)) : "–"}</dd></div></dl>
  </section>;
}
Results.propTypes = { results: PropTypes.object, failed: PropTypes.bool };

export function StatusPill({ status, names = STATUSES }) {
  return <span className="pm-pill" data-status={status}>{names.find(s => s[0] === status)?.[1]}</span>;
}
StatusPill.propTypes = { status: PropTypes.string.isRequired, names: PropTypes.array };

/** The big part and the small part of a reward, as on a coupon. */
export function worthOf(promo) {
  const value = Number(promo.rewardValue), cap = Number(promo.rewardMaxCap);
  if (promo.rewardType === "FREE_DELIVERY") return ["Free", "delivery"];
  return promo.rewardType === "PERCENTAGE_DISCOUNT" ? [`${value}%`, cap > 0 ? `off, up to ${rupees(cap)}` : "off"] : [rupees(value), "off"];
}

function OfferCard({ promo, now, result, onOpen, onSwitch, busy }) {
  const status = promoStatus(promo, now), goal = goalOf(promo), Icon = GOAL_ICONS[goal], [big, small] = worthOf(promo), limit = promo.totalUsageLimit, name = promo.code || "No code";
  const title = promo.title === rewardText({ rewardType: promo.rewardType, value: promo.rewardValue, cap: promo.rewardMaxCap }) ? "" : promo.title;
  return <li className="pm-card" data-goal={goal} data-status={status}>
    <button type="button" className="pm-ticket" onClick={onOpen}>
      <span className="pm-stub"><Icon weight="fill" /><b className={big.length > 5 ? "pm-small" : ""}>{big}</b><span>{small}</span></span>
      <span className="pm-body"><span className="pm-top"><strong>{name}</strong><StatusPill status={status} /></span>{title && <span className="pm-title">{title}</span>}<span className="pm-terms">{shortTerms(promo, now)}</span></span>
    </button>
    <div className="pm-foot">
      <span>{result?.orders ? <><b>{result.orders}</b> {result.orders === 1 ? "order" : "orders"}, <b>{rupees(result.given)}</b> given</> : "Not used yet"}{limit > 0 && <small> · {Math.max(0, limit - (promo.totalUsed || 0))} of {limit} left</small>}</span>
      <label><span className="sr-only">{name} on</span><Switch checked={Boolean(promo.isActive)} disabled={busy} onCheckedChange={onSwitch} /></label>
    </div>
  </li>;
}
OfferCard.propTypes = { promo: PropTypes.object.isRequired, now: PropTypes.string.isRequired, result: PropTypes.object, onOpen: PropTypes.func, onSwitch: PropTypes.func, busy: PropTypes.bool };

/** Every order that used an offer, newest first. */
export function Uses({ uses, failed, now, onOpen, manyPlaces }) {
  const [state, setState] = useState("all");
  if (failed) return <div className="kh-empty"><b>These orders didn't load</b>Please try again in a few minutes.</div>;
  if (!uses) return <div className="pm-list"><div className="pm-wait" /><div className="pm-wait" /></div>;
  if (!uses.length) return <div className="kh-empty"><b>No order has used an offer yet</b>Each one appears here with the customer, the order and what they saved.</div>;
  const names = { COUNTED: "Paid", UNPAID: "Not paid", CANCELLED: "Cancelled" }, shown = state === "all" ? uses : uses.filter(u => u.status === state);
  return <section>
    <div className="pm-filters" role="group" aria-label="Show orders"><button type="button" aria-pressed={state === "all"} onClick={() => setState("all")}>All <b>{uses.length}</b></button>
      {Object.entries(names).map(([id, name]) => <button key={id} type="button" data-status={id} aria-pressed={state === id} onClick={() => setState(id)}><i />{name} <b>{uses.filter(u => u.status === id).length}</b></button>)}</div>
    {shown.length ? <ul className="pm-rows">{shown.map(u => <li key={u.id}><button type="button" onClick={() => onOpen(u.promotionId)} data-off={u.status !== "COUNTED" || undefined}>
      <span className="pm-main"><b>{u.customer}</b><span>{u.code || u.title} · {dateText(u.placedAt, now)}, {timeText(u.placedAt)}</span><span>{u.orderNumber}{manyPlaces && u.location ? ` · ${u.location}` : ""}</span></span>
      <span className="pm-end"><b>{rupees(u.total)}</b>{u.status === "COUNTED" ? <span className="pm-saved">saved {rupees(u.saved)}</span> : <StatusPill status={u.status} names={Object.entries(names)} />}</span><CaretRightIcon weight="bold" />
    </button></li>)}</ul> : <div className="kh-empty">No orders here.</div>}
    <p className="kh-note pm-note">Totals leave out cancelled and unpaid orders. A cancelled order gives the customer their offer back.{uses.length >= 200 && " Showing the latest 200."}</p>
  </section>;
}
Uses.propTypes = { uses: PropTypes.array, failed: PropTypes.bool, now: PropTypes.string.isRequired, onOpen: PropTypes.func, manyPlaces: PropTypes.bool };
