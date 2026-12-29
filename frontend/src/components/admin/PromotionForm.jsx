import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import PropTypes from "prop-types";
import { CaretRightIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { categoriesOptions, menuOptions } from "@/query/options/menu";
import { businessNow, cleanCode, conditions, endAfter, giveawayWarning, promotionForm, promotionPayload, promotionProblem, promotionTitle, suggestedCode, workedExample } from "@/lib/promotionForm";
import { rupees } from "@/lib/expenseBills";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";

const REWARDS = [["FLAT_DISCOUNT", "₹ off"], ["PERCENTAGE_DISCOUNT", "% off"], ["FREE_DELIVERY", "Free delivery"]];
const COMBINE = [
  ["NONE", "On its own", "Can't be used with any other offer"],
  ["DELIVERY_ONLY", "With free delivery", "Only a free delivery offer can be added"],
  ["MULTIPLE_ALLOWED", "With other offers", "Works alongside offers that also allow it"],
];

const AUDIENCES = [["EVERYONE", "Everyone"], ["NEW", "New customers"], ["REGULARS", "Regulars"], ["AWAY", "Been away"]];
const WEEK = [["Mon", "Monday"], ["Tue", "Tuesday"], ["Wed", "Wednesday"], ["Thu", "Thursday"], ["Fri", "Friday"], ["Sat", "Saturday"], ["Sun", "Sunday"]];

/** Creates a promotion, or edits the one given. onSave resolves with an error message, or nothing when it saved. */
export default function PromotionForm({ promotion, draft, locations = [], onSave, onClose }) {
  const [form, setForm] = useState(() => promotionForm(promotion, draft));
  const [saving, setSaving] = useState(false), [tried, setTried] = useState(false), [error, setError] = useState("");
  const change = patch => { setError(""); setForm(f => ({ ...f, ...patch })); };
  const problem = promotionProblem(form), percent = form.rewardType === "PERCENTAGE_DISCOUNT", free = form.rewardType === "FREE_DELIVERY", automatic = form.promoType === "AUTOMATIC_DISCOUNT";
  const title = promotionTitle(form), code = suggestedCode(form), warning = giveawayWarning(form), example = workedExample(form), personal = form.otherRules.some(r => r.ruleType === "CUSTOMER"), now = businessNow(), from = form.startsAt > now ? form.startsAt : now;
  const places = form.scopes.filter(s => s.scopeType === "RESTAURANT"), food = form.scopes.filter(s => s.scopeType !== "RESTAURANT");
  // An older server doesn't say which rules a promotion has, and saving would then remove them.
  const stale = promotion && !promotion.rules;

  const bad = name => tried && problem?.field === name;
  const field = (name, extra) => ({ id: `promo-${name}`, "aria-invalid": bad(name) || undefined, "aria-describedby": bad(name) ? "promo-problem" : undefined, value: form[name], onChange: e => change({ [name]: e.target.value }), ...extra });
  const note = name => bad(name) && <span id="promo-problem" className="pf-bad">{problem.message}</span>;

  async function submit(e) {
    e.preventDefault();
    setTried(true);
    if (problem) {
      const input = document.getElementById(`promo-${problem.field}`);
      input?.scrollIntoView({ block: "center" });
      input?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    const message = await onSave(promotionPayload(form));
    if (message) { setError(message); setSaving(false); }
  }

  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pf sm:max-w-lg">
      <header className="pf-head">
        <DialogTitle className="kh-title">{promotion ? "Edit promotion" : "New promotion"}</DialogTitle>
        <Coupon form={form} title={title} now={now} />
      </header>
      <form id="promotion-form" className="pf-body" noValidate onSubmit={submit}>
        <fieldset className="pf-q"><legend>What do customers get?</legend>
          <div className="pf-seg">{REWARDS.map(([k, v]) => <button key={k} type="button" aria-pressed={form.rewardType === k} onClick={() => change({ rewardType: k })}>{v}</button>)}</div>
          <div className="pf-grid">
            {!free && <label className="kh-field">Discount<span className={`pf-money ${percent ? "" : "pf-pre"}`}>{!percent && <i>₹</i>}<input type="number" inputMode="decimal" min="0" max={percent ? 100 : undefined} step="any" placeholder={percent ? "20" : "120"} {...field("value")} />{percent && <i>%</i>}</span>{note("value")}</label>}
            {percent && <label className="kh-field">Most you'll give<span className="pf-money pf-pre"><i>₹</i><input type="number" inputMode="decimal" min="0" step="any" placeholder="No limit" {...field("cap")} /></span>{note("cap")}</label>}
            <label className={`kh-field ${percent || free ? "pf-full" : ""}`}>Minimum order<span className="pf-money pf-pre"><i>₹</i><input type="number" inputMode="decimal" min="0" step="any" placeholder="None" {...field("minimum")} /></span>{note("minimum")}</label>
          </div>
          {example && <p className="pf-sum">{example.text}</p>}
          {warning && <p className="pf-caution"><WarningIcon weight="fill" />{warning}</p>}
          {free && <p className="pf-caution"><WarningIcon weight="fill" />Your app doesn't charge for delivery, so this saves customers ₹0 today.</p>}
        </fieldset>

        <fieldset className="pf-q"><legend>How do they get it?</legend>
          <div className="pf-seg">{[["COUPON_CODE", "Coupon code"], ["AUTOMATIC_DISCOUNT", "No code"]].map(([k, v]) => <button key={k} type="button" aria-pressed={form.promoType === k} onClick={() => change({ promoType: k })}>{v}</button>)}</div>
          {automatic
            ? <p className="pf-hint">It comes off the bill by itself. When more than one fits, the customer gets the one that saves them most. Pre-orders don't get no-code offers.</p>
            : <div className="pf-grid"><label className="kh-field pf-full">Code<input type="text" autoCapitalize="characters" autoComplete="off" spellCheck="false" placeholder="SAVE120" {...field("code", { className: "pf-code", onChange: e => change({ code: cleanCode(e.target.value) }) })} />{note("code")}</label></div>}
          {!automatic && code && code !== form.code && !promotion && <div className="pf-chips"><button type="button" className="pf-chip" onClick={() => change({ code })}>Use {code}</button></div>}
          {!automatic && <p className="pf-hint">Customers see it under offers in the cart. The best offer they qualify for is applied for them.</p>}
        </fieldset>

        <section className="pf-q"><h3>What should it say?</h3>
          <div className="pf-grid" style={{ marginTop: 0 }}>
            <label className="kh-field pf-full">Name<input maxLength={100} placeholder="Name of the offer" {...field("title", { value: title, onChange: e => change({ title: e.target.value, titleEdited: true }) })} />{note("title")}</label>
            <label className="kh-field pf-full">Details (optional)<textarea rows={2} maxLength={500} placeholder="Anything else customers should know" {...field("description")} /></label>
          </div>
        </section>

        <section className="pf-q"><h3>When does it run?</h3>
          <div className="pf-grid" style={{ marginTop: 0 }}>
            <label className="kh-field pf-full">Starts<input type="datetime-local" {...field("startsAt")} /></label>
            <label className="kh-field pf-full">Ends<input type="datetime-local" min={form.startsAt || undefined} {...field("expiresAt")} />{note("expiresAt")}</label>
          </div>
          <div className="pf-chips" role="group" aria-label="Set the end">
            {[["Tonight", 0], ["7 days", 7], ["30 days", 30]].map(([label, days]) => { const end = endAfter(days, from); return <button key={label} type="button" className="pf-chip" aria-pressed={form.expiresAt === end} onClick={() => change({ expiresAt: end })}>{days === 0 && from !== now ? "Same day" : label}</button>; })}
            <button type="button" className="pf-chip" aria-pressed={!form.expiresAt} onClick={() => change({ expiresAt: "" })}>No end</button>
          </div>
          <p className="pf-hint">{form.startsAt ? "" : "With no start time it begins as soon as you save. "}Times are Indian time.</p>
          <label className="pf-toggle" style={{ marginTop: 14 }}><span>Only on some days or hours<small>By when the order is placed</small></span><Switch checked={form.timed} onCheckedChange={v => change({ timed: Boolean(v) })} /></label>
          {form.timed && <>
            <div className="pf-week" role="group" aria-label="Days">{WEEK.map(([short, long], i) => <button key={short} type="button" aria-label={long} aria-pressed={form.days.includes(i + 1)} onClick={() => change({ days: form.days.includes(i + 1) ? form.days.filter(d => d !== i + 1) : [...form.days, i + 1] })}>{short}</button>)}</div>
            {form.days.length === 0 && <p className="pf-hint">No day chosen means every day.</p>}
            <div className="pf-grid"><label className="kh-field">From<input type="time" {...field("from")} />{note("from")}</label><label className="kh-field">To<input type="time" {...field("to")} />{note("to")}</label></div>
          </>}
        </section>

        <section className="pf-q"><h3>Who can use it?</h3>
          {personal ? <p className="pf-hint" style={{ marginTop: 0 }}>This is a personal code. Only the customer who earned it can use it.</p> : <>
            <div className="pf-seg pf-four">{AUDIENCES.map(([k, v]) => <button key={k} type="button" aria-pressed={form.audience === k} onClick={() => change({ audience: k, ...(k === "NEW" && { perUser: "1" }) })}>{v}</button>)}</div>
            {form.audience === "NEW" && <p className="pf-hint">Customers who haven't placed an order at any food court.</p>}
            {form.audience === "REGULARS" && <div className="pf-grid"><label className="kh-field pf-full">Orders they have placed, at least<input type="number" inputMode="numeric" min="1" {...field("audienceOrders")} />{note("audienceOrders")}</label></div>}
            {form.audience === "AWAY" && <div className="pf-grid"><label className="kh-field pf-full">Days since their last order, at least<input type="number" inputMode="numeric" min="1" {...field("audienceDays")} />{note("audienceDays")}</label></div>}
            {form.audience === "AWAY" && <p className="pf-hint">They must have ordered before. Other customers don't see this offer.</p>}
          </>}
          <div className="pf-grid">
            <label className="kh-field">Uses per customer<input type="number" inputMode="numeric" min="1" placeholder="No limit" {...field("perUser")} />{note("perUser")}</label>
            <label className="kh-field">Uses in total<input type="number" inputMode="numeric" min="1" placeholder="No limit" {...field("total")} />{note("total")}</label>
          </div>
        </section>

        {(locations.length > 0 || places.length > 0) && <section className="pf-q"><h3>Where?</h3>
          <div className="pf-chips" style={{ marginTop: 0 }} role="group" aria-label="Food courts">
            <button type="button" className="pf-chip" aria-pressed={!places.length} onClick={() => change({ scopes: food })}>Every food court</button>
            {[...locations.map(l => ({ id: String(l.id), name: l.name })), ...places.filter(s => !locations.some(l => String(l.id) === s.scopeId)).map(s => ({ id: s.scopeId, name: `Food court ${s.scopeId}` }))].map(l => { const on = places.some(s => s.scopeId === l.id); return <button key={l.id} type="button" className="pf-chip" aria-pressed={on} onClick={() => change({ scopes: on ? form.scopes.filter(s => s.scopeType !== "RESTAURANT" || s.scopeId !== l.id) : [...form.scopes, { scopeType: "RESTAURANT", scopeId: l.id }] })}>{l.name}</button>; })}
          </div>
        </section>}

        <section className="pf-q"><h3>On which food?</h3><Targets scopes={form.scopes} onChange={scopes => change({ scopes })} /></section>

        <section className="pf-q"><details className="kh-more"><summary><span>Using it with other offers<span className="kh-soft block text-sm font-normal">{COMBINE.find(c => c[0] === form.stackMode)?.[1]}</span></span><CaretRightIcon weight="bold" /></summary>
          {COMBINE.map(([k, name, about]) => <label key={k} className="pf-radio"><input type="radio" name="combine" checked={form.stackMode === k} onChange={() => change({ stackMode: k })} /><span>{name}<small>{about}</small></span></label>)}
          <p className="pf-hint">The cart takes one offer per order today, so this has no effect yet.</p>
        </details></section>
      </form>
      <footer className="pf-foot">
        {(error || stale) && <p role="alert" className="kh-error">{error || "The server is still updating. Close this and try again in a few minutes."}</p>}
        <button type="submit" form="promotion-form" className="kh-btn kh-go" disabled={saving || stale}>{saving ? "Saving…" : promotion ? "Save changes" : "Create promotion"}</button>
      </footer>
    </DialogContent>
  </Dialog>;
}
PromotionForm.propTypes = { promotion: PropTypes.object, draft: PropTypes.object, locations: PropTypes.array, onSave: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

function Coupon({ form, title, now }) {
  const percent = form.rewardType === "PERCENTAGE_DISCOUNT", free = form.rewardType === "FREE_DELIVERY", set = Number(form.value) > 0;
  const worth = free ? "Free" : percent ? `${set ? Number(form.value) : 0}%` : rupees(set ? form.value : 0), terms = conditions(form, now);
  return <div className="pf-coupon" aria-label={`Preview: ${title || "nothing entered yet"}`} role="img">
    <div className={`pf-worth ${free || set ? "" : "pf-blank"} ${worth.length > 6 ? "pf-long" : ""}`}><b>{worth}</b><span>{free ? "delivery" : percent && Number(form.cap) > 0 ? `off, up to ${rupees(form.cap)}` : "off"}</span></div>
    <div className="pf-terms"><strong>{form.promoType === "AUTOMATIC_DISCOUNT" ? "No code needed" : form.code || "Your code"}</strong>{terms.length ? terms.map(t => <span key={t}>{t}</span>) : <span>Any order, any time</span>}</div>
  </div>;
}
Coupon.propTypes = { form: PropTypes.object.isRequired, title: PropTypes.string, now: PropTypes.string.isRequired };

/** Food an order must include. Names are shown; ids are saved. */
function Targets({ scopes, onChange }) {
  const [choosing, setChoosing] = useState(() => scopes.some(s => s.scopeType !== "RESTAURANT")), [search, setSearch] = useState("");
  const categories = useQuery({ ...categoriesOptions(), enabled: choosing }), items = useQuery({ ...menuOptions(), enabled: choosing });
  const options = useMemo(() => [
    ...(categories.data || []).map(c => ({ scopeType: "CATEGORY", scopeId: String(c.id), name: c.name })),
    ...(items.data || []).map(m => ({ scopeType: "MENU_ITEM", scopeId: String(m.id), name: m.name })),
  ], [categories.data, items.data]);
  const same = (a, b) => a.scopeType === b.scopeType && a.scopeId === b.scopeId;
  const food = scopes.filter(s => s.scopeType !== "RESTAURANT"), places = scopes.filter(s => s.scopeType === "RESTAURANT");
  const name = s => options.find(o => same(o, s))?.name || `${s.scopeType === "CATEGORY" ? "Category" : "Item"} ${s.scopeId}`;
  const found = options.filter(o => o.name.toLowerCase().includes(search.trim().toLowerCase()) && !scopes.some(s => same(s, o)));
  const hasBoth = food.some(s => s.scopeType === "CATEGORY") && food.some(s => s.scopeType === "MENU_ITEM");
  return <div>
    <div className="pf-seg"><button type="button" aria-pressed={!choosing} onClick={() => { setChoosing(false); onChange(places); }}>Whole menu</button><button type="button" aria-pressed={choosing} onClick={() => setChoosing(true)}>Selected food</button></div>
    {choosing && <>
      {food.length > 0 && <div className="pf-chips">{food.map(s => <button key={s.scopeType + s.scopeId} type="button" className="pf-chip" aria-label={`Remove ${name(s)}`} onClick={() => onChange(scopes.filter(x => !same(x, s)))}>{name(s)}<XIcon weight="bold" /></button>)}</div>}
      <label className="kh-field" style={{ marginTop: 14 }}>Add a category or dish<input type="text" enterKeyHint="search" placeholder="Search your menu" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} /></label>
      {found.length > 0 ? <ul className="pf-find">{found.slice(0, 40).map(o => <li key={o.scopeType + o.scopeId}><button type="button" onClick={() => { onChange([...scopes, { scopeType: o.scopeType, scopeId: o.scopeId }]); setSearch(""); }}>{o.name}<span>{o.scopeType === "CATEGORY" ? "Category" : "Dish"}</span></button></li>)}</ul>
        : <p className="pf-hint">{categories.isFetching || items.isFetching ? "Loading your menu…" : options.length ? "Nothing matches that." : "Choose a location on the Promotions page to see its menu."}</p>}
      <p className="pf-hint">The order must include {hasBoth ? "one of these categories and one of these dishes" : "at least one of these"}. The discount then applies to the whole order.</p>
    </>}
  </div>;
}
Targets.propTypes = { scopes: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };
