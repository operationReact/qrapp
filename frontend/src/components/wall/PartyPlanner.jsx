import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretLeftIcon, CaretRightIcon, CheckIcon, MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { Confetti, EventScene } from "@/components/party/Celebration";
import { hasPhotoSharing } from "@/lib/loginOptions";
import { createPartyOrder } from "@/services/party-order-service";
import { partyMenusOptions, wallPostOptions } from "@/services/wall-service";
import { MORE_DISHES, TABLE_DISHES, clock, crowdWords, monthDays, partyName, pictureOf, sceneOf, seats, served, skyOf } from "@/lib/celebrations";
import { PARTY_KINDS, PARTY_STEPS, guestCount, partyErrors, partyRequest, partyTotal, postTitle, rupees, stepWithError } from "@/lib/wall";
import "@/styles/party-planner.css";

const TIMES = [["13:00", "Lunch"], ["17:00", "Evening"], ["19:00", "Dinner"]], NEXT = ["Start planning", "They’re all invited", "That looks delicious", "Lock the date", "Send my party"];
const BIG = { Birthday: "Birthday", Housewarming: "House-\nwarming", Anniversary: "Anniver-\nsary", Corporate: "Office\nparty", "Baby Shower": "Baby\nshower", Engagement: "Engage-\nment", Wedding: "Wedding", Other: "Just\nbecause" };
const DRAFT = "bb-party-draft", BLANK = { kind: "Birthday", guests: "40", menuId: null, dishes: [], extras: [], date: "", time: "19:00", venue: "", notes: "", budget: "", from: null };
const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } };
const keepDraft = form => { try { if (form) sessionStorage.setItem(DRAFT, JSON.stringify(form)); else sessionStorage.removeItem(DRAFT); } catch { /* only a convenience */ } };
const picks = menu => String(menu?.dishes || "").split(",").map(dish => dish.trim()).filter(Boolean);

/** The form to begin with: one kept over sign-in, or the party being copied, or else the middle menu. */
function firstForm(draft, post, from, fixed) {
  if (draft && (!from || draft.from === from)) return { ...BLANK, ...draft, menuId: fixed.some(m => m.id === draft.menuId) ? draft.menuId : null };
  const menuId = fixed[Math.min(1, fixed.length - 1)]?.id ?? null;
  if (!post) return { ...BLANK, menuId };
  return { ...BLANK, menuId: post.menu?.length ? null : menuId, from: post.id, kind: PARTY_KINDS.some(k => k.value === post.eventType) ? post.eventType : BLANK.kind, guests: String(post.guests || BLANK.guests), dishes: post.menu || [] };
}

/** Plan a party step by step. The scene on top answers every choice: guests sit down, dishes land, the sky turns. */
export default function PartyPlanner({ from, step }) {
  const menus = useQuery(partyMenusOptions), inspired = useQuery(wallPostOptions(from));
  if (menus.isLoading || (from && inspired.isLoading)) return <div className="pl-wait" role="status" aria-label="Setting the table" />;
  return <Planner all={Array.isArray(menus.data?.menus) ? menus.data.menus : []} post={inspired.data} from={from} step={step} />;
}
PartyPlanner.propTypes = { from: PropTypes.number, step: PropTypes.number };

function Planner({ all, post, from, step = 1 }) {
  const { user } = useAuth(), { activeLocationId } = useActiveLocation(), navigate = useNavigate(), router = useRouter(), client = useQueryClient();
  const fixed = all.filter(m => m.kind === "MENU"), extras = all.filter(m => m.kind === "EXTRA");
  const [draft] = useState(readDraft), [form, setForm] = useState(() => firstForm(draft, post, from, fixed));
  const [errors, setErrors] = useState({}), [dish, setDish] = useState(""), [sent, setSent] = useState(false), top = useRef(null), moved = useRef(false);
  const at = Math.max(0, Math.min(4, step - 1)), search = n => ({ ...(from ? { from } : {}), ...(n > 0 ? { step: n + 1 } : {}) });
  const go = (n, options) => { moved.current = true; navigate({ to: "/new-party-order", search: search(n), ...options }); };
  // A plan kept over sign-in opens where it was left. Any other visit starts at the beginning.
  useEffect(() => { keepDraft(null); const start = draft ? 4 : 0; if (start !== at) navigate({ to: "/new-party-order", search: search(start), replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!moved.current) return; window.scrollTo({ top: 0, behavior: "instant" }); top.current?.querySelector("h2")?.focus({ preventScroll: true }); }, [at, sent]);
  const set = change => { setForm(f => ({ ...f, ...change })); setErrors({}); };

  const guests = guestCount(form.guests), menu = fixed.find(m => m.id === form.menuId) || null, chosen = extras.filter(e => form.extras.includes(e.id));
  const price = partyTotal(menu, chosen, guests), dishes = menu ? picks(menu) : form.dishes, scene = sceneOf(form.kind), name = partyName(form.kind);
  const toggle = (key, value) => set({ [key]: form[key].includes(value) ? form[key].filter(v => v !== value) : [...form[key], value] });
  const addDish = () => { const text = dish.trim().slice(0, 80); if (text && !form.dishes.some(d => d.toLowerCase() === text.toLowerCase())) set({ menuId: null, dishes: [...form.dishes, text] }); setDish(""); };
  const change = by => set({ guests: String(Math.max(10, Math.min(5000, by > 0 ? Math.floor(guests / 5) * 5 + 5 : Math.ceil(guests / 5) * 5 - 5))) });
  const book = useMutation({ mutationFn: () => createPartyOrder(partyRequest(form, extras, activeLocationId)), onSuccess: () => { moved.current = true; keepDraft(null); client.invalidateQueries({ queryKey: ["my-party-orders"] }); client.invalidateQueries({ queryKey: ["party-orders"] }); setSent(true); },
    onError: error => { if (error?.response?.status === 409) client.invalidateQueries({ queryKey: ["party-menus"] }); } });
  const next = event => {
    event.preventDefault();
    const found = partyErrors(form); setErrors(found);
    if (found[PARTY_STEPS[at]]) return;
    if (at < 4) { go(at + 1); return; }
    const missing = stepWithError(found);
    if (missing >= 0) { go(missing); return; }
    if (!user?.token) { keepDraft(form); navigate({ to: "/login", state: { from: "/new-party-order" } }); return; }
    book.mutate();
  };
  const back = () => { if (at > 0) go(at - 1, { replace: true }); else if (router.history.canGoBack()) router.history.back(); else navigate({ to: "/party-orders" }); };

  const when = form.date ? new Date(`${form.date}T00:00:00`) : null, day = when && when.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "long" });
  return <form ref={top} className="pl cl-page" data-event={scene} data-step={sent ? "sent" : at} onSubmit={next} noValidate data-testid="party-planner">
    <div className="pl-stage" data-sky={!sent && at < 3 ? "day" : skyOf(form.time)}>
      {at === 0 && !sent && <><EventScene scene={scene} key={scene} /><strong className="pl-title cl-display">{BIG[form.kind]}</strong></>}
      {(sent || (at > 0 && at < 4)) && <Table guests={guests} dishes={dishes} sent={sent} />}
      {at === 4 && !sent && <div className="pl-card"><div><EventScene scene={scene} /><strong className="cl-display">{BIG[form.kind]}</strong></div><p><b>{day ? `${day}, ${clock(form.time)}` : "Date to be picked"}</b><span>{guests} guests</span><span>{menu ? menu.name : dishes.join(", ") || "Food to be picked"}</span></p></div>}
      {!sent && <div className="pl-top"><button type="button" aria-label="Back" onClick={back}><CaretLeftIcon size={20} weight="bold" /></button>
        <span role="img" aria-label={`Step ${at + 1} of 5`}>{PARTY_STEPS.map((key, i) => <i key={key} data-on={i <= at || undefined} data-now={i === at || undefined} />)}</span></div>}
      {sent && <Confetti count={64} reach={170} />}
    </div>

    <div className="pl-panel" key={sent ? "sent" : at}>
      {sent ? <div className="pl-sent" role="status"><h2 tabIndex={-1} className="cl-display">Party sent!</h2><p>{name} for {guests} on {day}. {price ? `Your price is ${rupees(price.total)}. We’ll check the date and confirm it.` : "We’ll check the date and send your price."}</p></div>

        : at === 0 ? <>
          {post && <p className="pl-from"><img src={post.photos[0].thumbnailUrl || post.photos[0].imageUrl} alt="" /><span><b>Like {postTitle(post)}</b>{post.perGuest ? `Theirs was ${rupees(post.perGuest)} a guest. We’ll confirm your price.` : "Change anything you like."}</span></p>}
          <h2 tabIndex={-1}>What are we celebrating?</h2>
          <div className="pl-kinds">{PARTY_KINDS.map(k => <button key={k.value} type="button" data-event={sceneOf(k.value)} aria-pressed={form.kind === k.value} onClick={() => set({ kind: k.value })}>{k.value === "Other" ? "Just because" : partyName(k.value)}</button>)}</div></>

          : at === 1 ? <div className="pl-guests"><h2 tabIndex={-1} id="pl-guests">Who’s coming?</h2>
            <div><button type="button" aria-label="5 fewer guests" onClick={() => change(-1)} disabled={guests <= 10}><MinusIcon size={26} weight="bold" /></button>
              <input aria-label="Number of guests" className="cl-display" data-long={form.guests.length > 3 || undefined} inputMode="numeric" autoComplete="off" value={form.guests} onFocus={event => event.target.select()} onChange={event => set({ guests: event.target.value.replace(/\D/g, "").slice(0, 4) })} />
              <button type="button" aria-label="5 more guests" onClick={() => change(1)}><PlusIcon size={26} weight="bold" /></button></div>
            <p aria-live="polite">{crowdWords(guests)}</p>
            <input type="range" aria-label="Slide to set guests" min="10" max="200" step="5" value={Math.max(10, Math.min(200, guests))} onChange={event => set({ guests: event.target.value })} /></div>

            : at === 2 ? <><h2 tabIndex={-1}>Fill the table</h2>
              {fixed.length > 0 && <div className="pl-menus">{fixed.map(m => <button key={m.id} type="button" aria-pressed={form.menuId === m.id} onClick={() => set({ menuId: m.id })}><img src={pictureOf(picks(m)[0])} alt="" /><span><b>{m.name}</b><small>{m.dishes}</small></span><span><b>{rupees(m.price)}</b><small>a guest</small></span></button>)}
                <button type="button" aria-pressed={!form.menuId} onClick={() => set({ menuId: null })}><img src="/party/dish.svg" alt="" /><span><b>Choose dishes myself</b><small>We’ll send you the price</small></span></button></div>}
              {!form.menuId && <><div className="pl-dishes">{TABLE_DISHES.map(d => <button key={d} type="button" aria-pressed={form.dishes.includes(d)} onClick={() => toggle("dishes", d)}><img src={pictureOf(d)} alt="" /><span>{d}</span>{form.dishes.includes(d) && <i aria-hidden="true"><CheckIcon size={14} weight="bold" /></i>}</button>)}</div>
                <div className="pl-chips">{[...form.dishes.filter(d => !TABLE_DISHES.includes(d) && !MORE_DISHES.includes(d)), ...MORE_DISHES].map(d => <button key={d} type="button" aria-pressed={form.dishes.includes(d)} onClick={() => toggle("dishes", d)}>{form.dishes.includes(d) && <CheckIcon size={14} weight="bold" aria-hidden="true" />}{d}</button>)}</div>
                <div className="pl-add"><input aria-label="Something else" placeholder="Something else? Type it here" value={dish} maxLength={80} onChange={event => setDish(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addDish(); } }} />{dish.trim() && <button type="button" onClick={addDish}>Add</button>}</div></>}
              {extras.length > 0 && <><h3>Make it special</h3><div className="pl-extras">{extras.map(e => { const on = form.extras.includes(e.id); return <button key={e.id} type="button" aria-pressed={on} onClick={() => toggle("extras", e.id)}><span><b>{e.name}</b><small>{rupees(e.price)}</small></span><i aria-hidden="true">{on ? <CheckIcon size={15} weight="bold" /> : <PlusIcon size={15} weight="bold" />}</i></button>; })}</div></>}</>

              : at === 3 ? <><h2 tabIndex={-1}>Save the date{day ? `: ${day}` : ""}</h2><Calendar value={form.date} onPick={date => set({ date })} />
                <div className="pl-times">{TIMES.map(([value, label]) => <button key={value} type="button" aria-pressed={form.time === value} onClick={() => set({ time: value })}>{label}<small>{clock(value)}</small></button>)}</div>
                <label className="pl-time">Another time<input type="time" value={form.time} onChange={event => set({ time: event.target.value })} /></label></>

                : <><h2 tabIndex={-1}>Here’s your party</h2>
                  <label className="pl-field">Where shall we bring the food?<input value={form.venue} maxLength={255} autoComplete="street-address" placeholder="Block, flat or hall" onChange={event => set({ venue: event.target.value })} /></label>
                  <label className="pl-field">Anything we should know?<textarea rows={2} maxLength={1000} value={form.notes} placeholder="Jain food, allergies, a cake at 8 pm" onChange={event => set({ notes: event.target.value })} /></label>
                  {!menu && <label className="pl-field">Budget in ₹, if you have one<input inputMode="numeric" value={form.budget} placeholder="For the whole party" onChange={event => set({ budget: event.target.value.replace(/\D/g, "").slice(0, 8) })} /></label>}
                  <p className="pl-promise">{price ? "We check your date first. You pay nothing today." : "We send you the price first. You pay nothing today."}</p></>}
      {!sent && errors[PARTY_STEPS[at]] && <p className="pl-error" role="alert">{errors[PARTY_STEPS[at]]}</p>}
      {!sent && book.isError && <p className="pl-error" role="alert">{book.error?.response?.data?.message || "Your party didn’t go through. Please try again."}</p>}
    </div>

    <div className="pl-bar">{sent ? <><Link to="/party-orders" replace className="pl-see">See my party</Link>{hasPhotoSharing() && <Link to="/wall-of-happiness" className="pl-wall">Look at the Wall of Happiness</Link>}</>
      : <>{price && at > 0 && <p aria-live="polite"><strong>{rupees(price.total)}</strong><span>{rupees(price.each)} a guest, all in</span></p>}<button type="submit" className="cl-new" disabled={book.isPending}>{book.isPending ? "Sending…" : NEXT[at]}</button></>}</div>
  </form>;
}
Planner.propTypes = { all: PropTypes.array.isRequired, post: PropTypes.object, from: PropTypes.number, step: PropTypes.number };

/** The laid table: bunting, guests who bob in, dishes that drop. */
function Table({ guests, dishes, sent }) {
  const { front, back } = seats(guests), place = x => ({ left: `calc(50% + ${x}px)` });
  const person = (seat, row) => <div key={seat.key} data-row={row} style={place(seat.x)}><img src={`/hero-cards/guest-${seat.who}.webp`} alt="" style={{ animationDelay: `-${seat.wait}s` }} /></div>;
  return <div className="pl-table" aria-hidden="true"><span className="pl-moon" /><div className="pl-bunting">{Array.from({ length: 11 }, (_, i) => <i key={i} style={{ "--i": i }} />)}</div>
    {sent && front.map((seat, i) => <img key={`arm-${seat.key}`} className="pl-arm" src={`/hero-cards/arm-${i % 6}.webp`} alt="" style={place(seat.x + 31)} />)}
    <div className="pl-people">{back.map(seat => person(seat, "back"))}{front.map(seat => person(seat, "front"))}</div><div className="pl-cloth" />
    {served(dishes).map(d => <img key={d.name} className="pl-dish" src={d.src} alt="" style={{ ...place(d.x), bottom: d.y, width: d.w, height: d.h }} />)}</div>;
}
Table.propTypes = { guests: PropTypes.number.isRequired, dishes: PropTypes.array.isRequired, sent: PropTypes.bool };

function Calendar({ value, onPick }) {
  const now = new Date(), [shown, setShown] = useState(() => { const d = value ? new Date(`${value}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3); return d.getFullYear() * 12 + d.getMonth(); });
  const first = now.getFullYear() * 12 + now.getMonth(), year = Math.floor(shown / 12), month = shown % 12;
  return <div className="pl-calendar"><div className="pl-month"><button type="button" aria-label="Earlier month" disabled={shown <= first} onClick={() => setShown(shown - 1)}><CaretLeftIcon size={18} weight="bold" /></button><strong aria-live="polite">{new Date(year, month, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong><button type="button" aria-label="Later month" disabled={shown >= first + 12} onClick={() => setShown(shown + 1)}><CaretRightIcon size={18} weight="bold" /></button></div>
    <div className="pl-days">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}{monthDays(year, month, now).map((d, i) => d ? <button key={d.value} type="button" aria-label={d.label} aria-pressed={d.value === value} disabled={d.off} data-weekend={d.weekend || undefined} onClick={() => onPick(d.value)}>{d.day}</button> : <i key={i} />)}</div></div>;
}
Calendar.propTypes = { value: PropTypes.string, onPick: PropTypes.func.isRequired };
