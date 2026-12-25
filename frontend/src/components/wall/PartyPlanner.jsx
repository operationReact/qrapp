import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, MinusIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import { hasPhotoSharing } from "@/lib/loginOptions";
import { createPartyOrder } from "@/services/party-order-service";
import { partyMenusOptions, wallPostOptions } from "@/services/wall-service";
import { PARTY_KINDS, guestCount, kindOf, partyErrors, partyRequest, partyTotal, postTitle, rupees, tomorrow, weekendDays } from "@/lib/wall";

const DISHES = ["Veg Biryani", "Chicken Biryani", "Paneer Butter Masala", "Chicken Curry", "Dal Makhani", "Veg Fried Rice", "Butter Naan", "Samosa", "Chicken Tikka", "Live Dosa Counter", "Gulab Jamun", "Raita", "Salad", "Masala Chaas"];
const TIMES = [["13:00", "Lunch, 1 PM"], ["17:00", "Snacks, 5 PM"], ["19:00", "Dinner, 7 PM"]];
const DRAFT = "bb-party-draft", BLANK = { kind: "Birthday", guests: "40", menuId: null, dishes: [], extras: [], date: "", time: "", venue: "", notes: "", budget: "", from: null };
const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } };
const keepDraft = form => { try { if (form) sessionStorage.setItem(DRAFT, JSON.stringify(form)); else sessionStorage.removeItem(DRAFT); } catch { /* only a convenience */ } };

/** The form to begin with: one kept over sign-in, or the party being copied, or else the middle menu. */
function firstForm(draft, post, from, fixed) {
  if (draft && (!from || draft.from === from)) return { ...BLANK, ...draft, menuId: fixed.some(m => m.id === draft.menuId) ? draft.menuId : null };
  const menuId = fixed[Math.min(1, fixed.length - 1)]?.id ?? null;
  if (!post) return { ...BLANK, menuId };
  return { ...BLANK, menuId: post.menu?.length ? null : menuId, from: post.id, kind: PARTY_KINDS.some(k => k.value === post.eventType) ? post.eventType : BLANK.kind, guests: String(post.guests || BLANK.guests), dishes: post.menu || [] };
}

/** Plan a party: occasion, guests, food, extras and time, with the price following every change when the menu has one. */
export default function PartyPlanner({ from }) {
  const menus = useQuery(partyMenusOptions), inspired = useQuery(wallPostOptions(from));
  if (menus.isLoading || (from && inspired.isLoading)) return <div className="wl-skeleton" role="status" aria-label="Loading party menus" />;
  return <Planner all={Array.isArray(menus.data?.menus) ? menus.data.menus : []} post={inspired.data} from={from} />;
}
PartyPlanner.propTypes = { from: PropTypes.number };

function Planner({ all, post, from }) {
  const { user } = useAuth(), navigate = useNavigate(), client = useQueryClient();
  const fixed = all.filter(m => m.kind === "MENU"), extras = all.filter(m => m.kind === "EXTRA");
  const [form, setForm] = useState(() => firstForm(readDraft(), post, from, fixed));
  const [errors, setErrors] = useState({}), [dish, setDish] = useState(""), [other, setOther] = useState(false), [sent, setSent] = useState(false);
  const top = useRef(null), days = weekendDays();
  useEffect(() => keepDraft(null), []);
  const set = change => { setForm(f => ({ ...f, ...change })); setErrors({}); };

  const guests = guestCount(form.guests), menu = fixed.find(m => m.id === form.menuId) || null, chosen = extras.filter(e => form.extras.includes(e.id));
  const price = partyTotal(menu, chosen, guests), addDish = name => { const text = name.trim(); if (text && !form.dishes.some(d => d.toLowerCase() === text.toLowerCase())) set({ dishes: [...form.dishes, text.slice(0, 80)] }); setDish(""); };
  const toggle = (key, value) => set({ [key]: form[key].includes(value) ? form[key].filter(v => v !== value) : [...form[key], value] });
  const step = by => set({ guests: String(Math.max(10, Math.min(5000, by > 0 ? Math.floor(guests / 5) * 5 + 5 : Math.ceil(guests / 5) * 5 - 5))) });
  const book = useMutation({ mutationFn: () => createPartyOrder(partyRequest(form, extras)), onSuccess: () => { keepDraft(null); client.invalidateQueries({ queryKey: ["my-party-orders"] }); client.invalidateQueries({ queryKey: ["party-orders"] }); setSent(true); },
    onError: error => { if (error?.response?.status === 409) client.invalidateQueries({ queryKey: ["party-menus"] }); } });
  const submit = event => {
    event.preventDefault();
    const found = partyErrors(form); setErrors(found);
    const first = ["guests", "dishes", "when"].find(key => found[key]);
    if (first) { top.current?.querySelector(`[data-part="${first}"]`)?.scrollIntoView({ block: "center" }); return; }
    if (!user?.token) { keepDraft(form); navigate({ to: "/login", state: { from: "/new-party-order" } }); return; }
    book.mutate();
  };

  if (sent) return <section className="pp-done" role="status"><img src={kindOf(form.kind).art} alt="" /><h1>Your request is in</h1>
    <p>{price ? `The price for ${guests} guests is ${rupees(price.total)}. We'll check the date and confirm it.` : "We'll check the date and send you the price."} You pay nothing until then.</p>
    <Link to="/party-orders" replace className="wl-main">See my booking</Link>{hasPhotoSharing() && <Link to="/wall-of-happiness" className="wl-plain">Look at the Wall of Happiness</Link>}</section>;

  return <form ref={top} className="pp" onSubmit={submit} noValidate data-testid="party-planner">
    <header className="pp-hero"><img src={kindOf(form.kind).art} alt="" /><div><h1>Your party, our kitchen</h1><p>{fixed.length ? "See your price as you plan. Pay nothing until we confirm." : "Tell us what you need and we'll send you the price."}</p></div></header>
    <div className="pp-body">
      {post && <p className="pp-from"><img src={post.photos[0].thumbnailUrl || post.photos[0].imageUrl} alt="" /><span><b>Like {postTitle(post)}</b>{post.perGuest ? `Theirs was ${rupees(post.perGuest)} a guest. We'll confirm your price.` : "Change anything you like."}</span></p>}
      <section><h2>What are you celebrating?</h2><div className="pp-chips">{PARTY_KINDS.map(k => <button key={k.value} type="button" aria-pressed={form.kind === k.value} onClick={() => set({ kind: k.value })}>{k.label}</button>)}</div></section>

      <section data-part="guests"><div className="pp-line"><h2 id="pp-guests">How many guests?</h2><div className="pp-count"><button type="button" aria-label="5 fewer guests" onClick={() => step(-1)} disabled={guests <= 10}><MinusIcon size={18} weight="bold" /></button>
        <input aria-labelledby="pp-guests" inputMode="numeric" autoComplete="off" value={form.guests} onFocus={event => event.target.select()} onChange={event => set({ guests: event.target.value.replace(/\D/g, "").slice(0, 4) })} />
        <button type="button" aria-label="5 more guests" onClick={() => step(1)}><PlusIcon size={18} weight="bold" /></button></div></div>
        <input type="range" aria-label="Slide to set guests" min="10" max="200" step="5" value={Math.max(10, Math.min(200, guests))} onChange={event => set({ guests: event.target.value })} />
        {errors.guests && <p className="pp-error" role="alert">{errors.guests}</p>}</section>

      <section data-part="dishes"><h2>{fixed.length ? "Pick a menu" : "What would you like to eat?"}</h2>
        {fixed.length > 0 && <div className="pp-menus">{fixed.map((m, i) => <button key={m.id} type="button" aria-pressed={form.menuId === m.id} onClick={() => set({ menuId: m.id })}><img src={PARTY_KINDS[[0, 1, 3][i % 3]].art} alt="" /><span><b>{m.name}</b><small>{m.dishes}</small></span><span><b>{rupees(m.price)}</b><small>a guest</small></span></button>)}
          <button type="button" aria-pressed={!form.menuId} className="pp-own" onClick={() => set({ menuId: null })}><span><b>Choose dishes myself</b><small>We&apos;ll send you the price</small></span></button></div>}
        {!form.menuId && <div className="pp-dishes"><div className="pp-chips">{[...form.dishes.filter(d => !DISHES.includes(d)), ...DISHES].map(d => <button key={d} type="button" aria-pressed={form.dishes.includes(d)} onClick={() => toggle("dishes", d)}>{d}{form.dishes.includes(d) && <XIcon size={13} weight="bold" aria-hidden="true" />}</button>)}</div>
          <div className="pp-add"><input aria-label="Another dish" placeholder="Another dish" value={dish} maxLength={80} onChange={event => setDish(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addDish(dish); } }} /><button type="button" onClick={() => addDish(dish)} disabled={!dish.trim()}>Add</button></div></div>}
        {errors.dishes && <p className="pp-error" role="alert">{errors.dishes}</p>}</section>

      {extras.length > 0 && <section><h2>Make it special</h2><div className="pp-extras">{extras.map(e => { const on = form.extras.includes(e.id); return <button key={e.id} type="button" aria-pressed={on} onClick={() => toggle("extras", e.id)}><span><b>{e.name}</b><small>{rupees(e.price)}</small></span><i aria-hidden="true">{on ? <CheckIcon size={14} weight="bold" /> : <PlusIcon size={14} weight="bold" />}</i></button>; })}</div></section>}

      <section data-part="when"><h2>When?</h2><div className="pp-days">{days.map(d => <button key={d.value} type="button" aria-pressed={!other && form.date === d.value} onClick={() => { setOther(false); set({ date: d.value }); }}><small>{d.top}</small><b>{d.name}</b></button>)}
          <button type="button" aria-pressed={other || (Boolean(form.date) && !days.some(d => d.value === form.date))} onClick={() => setOther(true)}><small>Other</small><b>date</b></button></div>
        <div className="pp-times">{TIMES.map(([value, label]) => <button key={value} type="button" aria-pressed={form.time === value} onClick={() => set({ time: value })}>{label}</button>)}</div>
        {(other || (form.date && !days.some(d => d.value === form.date)) || (form.time && !TIMES.some(([value]) => value === form.time))) && <div className="pp-pick"><label>Day<input type="date" min={tomorrow()} value={form.date} onChange={event => set({ date: event.target.value })} /></label><label>Time<input type="time" value={form.time} onChange={event => set({ time: event.target.value })} /></label></div>}
        {errors.when && <p className="pp-error" role="alert">{errors.when}</p>}</section>

      <section className="pp-more"><label>Where? <small>Block, flat or address</small><input value={form.venue} maxLength={255} autoComplete="street-address" onChange={event => set({ venue: event.target.value })} /></label>
        {!form.menuId && <label>Budget in ₹ <small>If you have one</small><input inputMode="numeric" value={form.budget} onChange={event => set({ budget: event.target.value.replace(/\D/g, "").slice(0, 8) })} /></label>}
        <label>Anything else? <small>Allergies, Jain food, serving staff</small><textarea rows={2} maxLength={1000} value={form.notes} onChange={event => set({ notes: event.target.value })} /></label></section>
      {book.isError && <p className="pp-error" role="alert">{book.error?.response?.data?.message || "Your request didn't go through. Please try again."}</p>}
    </div>
    <div className="pp-bar"><div aria-live="polite">{price ? <><strong>{rupees(price.total)}</strong><span>{rupees(price.each)} a guest, all in</span></> : <><strong>We&apos;ll send the price</strong><span>{guests || 0} guests</span></>}</div><button type="submit" disabled={book.isPending}>{book.isPending ? "Sending…" : "Book a party"}</button></div>
  </form>;
}
Planner.propTypes = { all: PropTypes.array.isRequired, post: PropTypes.object, from: PropTypes.number };
