import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "@tanstack/react-router";
import { CheckIcon, HandbagIcon, MapPinIcon, XIcon } from "@phosphor-icons/react";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { spotOf } from "@/lib/foodCourtIdentity";
import { smallImage } from "@/lib/smallImage";
import FastImage from "@/components/shared/FastImage";
import { baseURL } from "@/services";
import { formatOrderTime } from "@/components/orders/orderPresentation";
import { burned, hasFood, hasShown, inOrderOfInterest, itemCount, markShown, orderCall, scenesOf, slidesOf, stepOf, wordsFor } from "@/lib/liveOrder";
import { drawBar, drawIntro, drawStage, INTRO_SECONDS, isOverFire, loadShow, panPose, PICTURES, plateOf, play, spark, ticketOf } from "./scenes";
import "@/styles/live-order.css";

const CALM = "(prefers-reduced-motion: reduce)";
const isCalm = () => window.matchMedia(CALM).matches;
// Far enough into any scene that everything has arrived: used when nothing may move, or the reveal was already seen.
const SETTLED = 60;
// The bar's canvas is this much wider on each side, so flying herbs and flames are not cut off.
const EDGE = 16;
const absolute = (url) => (!url ? null : /^https?:/.test(url) ? url : `${baseURL}${url}`);

const loadPhoto = (src) => new Promise((resolve) => {
  const attempt = (url, next) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => (next ? attempt(next) : resolve(null)); image.src = url; };
  const small = smallImage(src, 1024); // One photo, drawn large on a sharp screen: use the biggest copy.
  attempt(small, small === src ? null : src);
});

const signatureOf = (order, spot) => JSON.stringify([order.id, order.paid, order.status === "CANCELLED", order.total, order.items, spot]);

/** Up to three of the customer's own photos, food first: what is under the golden lid. */
const servedOf = (order) => [...new Set([...(order.items || [])].sort((a, b) => Boolean(a.packed) - Boolean(b.packed)).map((item) => item.imageUrl).filter(Boolean))].slice(0, 3);

async function paintArt(order, spot) {
  const scenes = scenesOf(order), photos = [...new Set(scenes.map((scene) => scene.photo).filter(Boolean).concat(servedOf(order)))];
  const [art, ...images] = await Promise.all([loadShow(), ...photos.map((photo) => loadPhoto(absolute(photo))), document.fonts?.load?.('700 15px "Instrument Sans"')]);
  const plates = {};
  photos.forEach((photo, i) => { if (images[i]) plates[photo] = plateOf(images[i], scenes.find((scene) => scene.photo === photo)?.kind); });
  const under = servedOf(order).map((photo) => plates[photo]).filter(Boolean);
  return {
    art, plates,
    served: under.length ? under : scenes.some(({ kind }) => kind === "pan") ? null : [plateOf(null)],
    ticket: ticketOf({ place: order.locationName || "Your order", spot, call: orderCall(order), items: order.items || [], total: order.total, paid: order.paid, cancelled: order.status === "CANCELLED" }),
  };
}

/** The pictures of every order: its ticket and a plate per item. Painted once and kept while the order does not change. */
function useArts(orders, spotFor) {
  const [arts, setArts] = useState({});
  const wanted = orders.map((order) => signatureOf(order, spotFor(order)));
  const key = wanted.join("\n");
  useEffect(() => {
    let live = true;
    orders.forEach((order, i) => {
      paintArt(order, spotFor(order)).then((art) => { if (live) setArts((all) => ({ ...all, [order.id]: { ...art, signature: wanted[i] } })); })
        .catch(() => { /* No pictures: the words and the number still show. */ });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key covers every field the pictures use
  }, [key]);
  return arts;
}

/** What the drawing needs to know about one slide. */
const sceneArt = (art, order, scene) => ({ ...art, step: stepOf(order), kind: scene.kind, done: scene.done, plate: art.plates[scene.photo] || plateOf(null), plates: art.served });

/** True when a pop-up is open or the customer is typing: not the time to take over the screen. */
const isBusy = () => Boolean(document.querySelector('[role="dialog"],[role="alertdialog"],dialog[open]')) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
const isFresh = (order) => stepOf(order) >= 0 && stepOf(order) < 2 && Date.now() - Date.parse(order.createdAt) < 15 * 60e3;

const orderOf = (key) => String(key).split("/")[0];

/**
 * Goes round a list of keys (joined by line breaks) by itself, one after another. Swiping moves by hand,
 * a finger on it or `hold` stops it, and `pick` stays on one until the next swipe.
 */
function useRound(keyList, seconds, hold) {
  const [at, setAt] = useState({ key: "", way: 1, stay: false });
  const [held, setHeld] = useState(false);
  const start = useRef(null), swiped = useRef(false);
  const keys = keyList.split("\n"), found = keys.indexOf(at.key);
  // A slide that changed (the kitchen moved the order on) gives way to the same order's next one, not to the first in the list.
  const index = found >= 0 ? found : Math.max(0, keys.findIndex((key) => orderOf(key) === orderOf(at.key)));
  const count = keys.length, next = keys[(index + 1) % count], previous = keys[(index - 1 + count) % count];
  const resting = hold || held || at.stay || count < 2;
  useEffect(() => {
    if (resting || isCalm()) return undefined;
    const timer = setTimeout(() => setAt({ key: next, way: 1, stay: false }), seconds * 1000);
    return () => clearTimeout(timer);
  }, [resting, seconds, next]);
  const go = (way) => setAt({ key: way > 0 ? next : previous, way, stay: false });
  return {
    index, way: at.way, go, pick: (key) => setAt({ key, way: 1, stay: true }), setAt,
    wasSwipe: () => { const was = swiped.current; swiped.current = false; return was; }, // a swipe is not also a tap
    handlers: {
      onPointerDown: (event) => { swiped.current = false; start.current = { x: event.clientX, y: event.clientY }; setHeld(true); },
      onPointerUp: (event) => {
        const from = start.current; start.current = null; setHeld(false);
        const dx = from ? event.clientX - from.x : 0;
        if (count > 1 && Math.abs(dx) > 34 && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.4) { swiped.current = true; go(dx < 0 ? 1 : -1); }
      },
      onPointerCancel: () => { start.current = null; setHeld(false); },
    },
  };
}

export default function LiveOrderShow({ orders, updatedAt }) {
  const { availableLocations } = useActiveLocation();
  const spotFor = (order) => spotOf(availableLocations?.find((item) => String(item.id) === String(order.locationId)));
  const [closed, setClosed] = useState([]); // also kept on the phone, so they stay closed after a restart
  const [landed, setLanded] = useState([]); // orders whose ticket has flown in
  const [open, setOpen] = useState(null); // null, or {id, reveal: whether to play the big moment}
  const bar = useRef(null);
  const waiting = useMemo(() => inOrderOfInterest(orders).filter((order) => !closed.includes(order.id) && !hasShown(order.id, "closed")), [orders, closed]);
  const arts = useArts(waiting, spotFor);
  const live = waiting.filter((order) => stepOf(order) >= 0);

  // The ticket flies in once, for an order just placed on this phone. Until it lands the bar does not mention it.
  const arriving = isCalm() || open ? undefined : live.find((order) => isFresh(order) && !landed.includes(order.id) && !hasShown(order.id, "ticket"));
  const inBar = waiting.filter((order) => order !== arriving);
  const slides = slidesOf(inBar);
  const round = useRound(slides.map((slide) => slide.key).join("\n"), 4.2, Boolean(open || arriving));
  const { setAt } = round;

  const arrivingId = arriving?.id, arrivingArt = arriving && arts[arriving.id];
  const land = () => { markShown(arrivingId, "ticket"); setLanded((ids) => [...ids, arrivingId]); setAt({ key: `${arrivingId}/`, way: 1 }); };
  useEffect(() => {
    if (!arrivingId || arrivingArt) return undefined;
    const giveUp = setTimeout(() => { markShown(arrivingId, "ticket"); setLanded((ids) => [...ids, arrivingId]); }, 5000); // a slow network must not hide the order
    return () => clearTimeout(giveUp);
  }, [arrivingId, arrivingArt]);

  const ready = arriving ? undefined : live.find((order) => stepOf(order) === 2 && arts[order.id] && !hasShown(order.id, "reveal"));
  const readyId = ready?.id;
  useEffect(() => {
    if (!readyId) return undefined;
    const announce = () => {
      if (document.hidden) return;
      markShown(readyId, "reveal"); markShown(readyId, "ticket");
      setAt({ key: `${readyId}/`, way: 1 });
      if (isCalm() || (!open && isBusy())) return; // the gold bar still says it is ready
      navigator.vibrate?.([70, 50, 130]);
      setOpen({ id: readyId, reveal: true });
    };
    announce();
    document.addEventListener("visibilitychange", announce, { once: true });
    return () => document.removeEventListener("visibilitychange", announce);
  }, [readyId, open, setAt]);

  // Leave room so the bar never hides the end of the page.
  const any = waiting.length > 0;
  useEffect(() => {
    if (!any) return undefined;
    document.documentElement.dataset.liveOrder = "true";
    return () => { delete document.documentElement.dataset.liveOrder; };
  }, [any]);

  if (!any) return null;
  const dismiss = (id) => { markShown(id, "closed"); setOpen(null); setClosed((ids) => [...ids, id]); };
  if (!live.length) return createPortal(<CancelledBar order={waiting[0]} onClose={() => dismiss(waiting[0].id)} />, document.body);

  const slide = slides[Math.min(round.index, slides.length - 1)];
  const opened = open && live.find((order) => order.id === open.id);
  return createPortal(<>
    {arrivingArt && <Intro key={arrivingId} art={arrivingArt} onDone={land} />}
    {slide && <Bar ref={bar} slide={slide} round={round} orders={inBar} art={arts[slide.order.id]} spot={spotFor(slide.order)} updatedAt={updatedAt} many={slides.length > 1}
      onOpen={() => setOpen({ id: slide.order.id, reveal: false })} />}
    {opened && <Stage order={opened} art={arts[opened.id]} spot={spotFor(opened)} updatedAt={updatedAt} others={live} from={bar}
      reveal={open.reveal || !hasShown(opened.id, "reveal")} onClose={() => { setAt({ key: `${opened.id}/`, way: 1 }); setOpen(null); }} onChoose={(id) => setOpen({ id, reveal: false })} onCollected={() => dismiss(opened.id)} />}
    <p className="sr-only" role="status">{live.map((order) => `Order ${orderCall(order)}: ${stepOf(order) === 2 ? `ready. Collect from ${order.locationName || "the counter"} ${spotFor(order)}` : stepOf(order) === 1 ? "being made" : "placed"}.`).join(" ")}</p>
  </>, document.body);
}

function CancelledBar({ order, onClose }) {
  const navigate = useNavigate();
  return <div className="blo-bar blo-cancelled" role="status">
    <button type="button" className="blo-cancelled-main" onClick={() => navigate({ to: "/orders" })}>
      <strong>Order {orderCall(order)} was cancelled</strong><span>{order.paid ? "Tap to see your refund" : "Tap to see your orders"}</span>
    </button>
    <button type="button" className="blo-icon" aria-label="Hide this message" onClick={onClose}><XIcon size={18} weight="bold" /></button>
  </div>;
}

function Bar({ ref, slide, round, orders, art, spot, updatedAt, many, onOpen }) {
  const { way, go, handlers, wasSwipe } = round;
  const navigate = useNavigate();
  const { order, scene, key } = slide;
  const canvas = useRef(null), line = useRef(null), before = useRef(null);
  const at = useBurn(line, order, updatedAt);
  const step = stepOf(order), words = wordsFor(order, scene, { spot, clock: formatOrderTime });
  const { kind, photo, done } = scene;
  useEffect(() => {
    if (!art) return undefined;
    const calm = isCalm(), now = sceneArt(art, order, { kind, photo, done }), last = before.current;
    let seen = 0;
    const stop = play(canvas.current, (g, t, { width, height, lite }) => {
      seen = t;
      const track = line.current, k = calm || !last ? 1 : 1 - (1 - Math.min(1, t / .5)) ** 3;
      g.translate(EDGE, height - 84);
      if (k < 1) { g.save(); g.globalAlpha = 1 - k; g.translate(-46 * way * k, 0); drawBar(g, art.art, last.t + t, { ...last.scene, lite, since: SETTLED }); g.restore(); }
      g.save(); g.globalAlpha = k; g.translate(46 * way * (1 - k), 0); drawBar(g, art.art, t, { ...now, lite, since: calm || last ? SETTLED : t }); g.restore();
      if (track && width) spark(g, t, track.offsetLeft + track.offsetWidth * at.current, track.offsetTop + track.offsetHeight / 2, .85);
    }, { fps: 24, still: calm ? 1.4 : null, sharp: 3 });
    return () => { before.current = { scene: now, t: seen }; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the slide's key stands for the order and the scene it shows
  }, [art, key, at]);
  const moves = { ArrowRight: 1, ArrowLeft: -1 };
  return <button ref={ref} type="button" className="blo-bar" data-step={step} style={{ "--dots": Math.min(orders.length, 6) }} {...handlers}
    onClick={() => { if (wasSwipe()) return; if (step < 0) navigate({ to: "/orders" }); else onOpen(); }}
    onKeyDown={(event) => { if (many && moves[event.key]) { event.preventDefault(); go(moves[event.key]); } }}
    aria-label={`Order ${orderCall(order)}. ${words.bar} ${words.sub}. Open`}>
    <canvas ref={canvas} className="blo-bar-art" aria-hidden="true" />
    <span key={key} className="blo-bar-words" style={{ "--way": way }}>
      <strong>{words.bar}</strong>
      <span className="blo-bar-number">{orderCall(order)}</span>
      <span className="blo-bar-sub">{words.sub}</span>
    </span>
    {orders.length > 1 && <span className="blo-dots" aria-hidden="true">{orders.slice(0, 6).map((item) => <i key={item.id} data-on={item.id === order.id || undefined} />)}</span>}
    {(step === 0 || step === 1) && <span key={order.id} ref={line} className="blo-line" data-step={step} style={{ "--burned": burned(order) }} aria-hidden="true"><i /><b /><b /><b /></span>}
  </button>;
}

/** Keeps the gold line burning between two answers from the server. */
function useBurn(line, order, updatedAt) {
  const at = useRef(0);
  useEffect(() => {
    const move = () => {
      at.current = burned(order, Math.max(0, Date.now() - updatedAt) / 1000);
      line.current?.style.setProperty("--burned", at.current);
    };
    move();
    const timer = setInterval(move, 2000);
    return () => clearInterval(timer);
  }, [line, order, updatedAt]);
  return at;
}

function Intro({ art, onDone }) {
  const canvas = useRef(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    let finished = false;
    return play(canvas.current, (g, t, { width, height }) => {
      const unit = Math.min(width / 360, height / 640, 1.25), wide = width > 767;
      const view = { w: width / unit, h: height / unit, to: { x: (wide ? width - 306 : Math.max(16, (width - 344) / 2) + 62) / unit, y: (height - (wide ? 66 : 112)) / unit } };
      g.scale(unit, unit); drawIntro(g, art.art, t, art, view);
      if (t > INTRO_SECONDS && !finished) { finished = true; done.current(); }
    }, { fps: 40 });
  }, [art]);
  return <canvas ref={canvas} className="blo-intro" aria-hidden="true" />;
}

function Stage({ order, art, spot, updatedAt, others, reveal, from, onClose, onChoose, onCollected }) {
  const dialog = useRef(null), canvas = useRef(null), back = useRef(null), line = useRef(null), pills = useRef(null);
  const step = stepOf(order), scenes = scenesOf(order);
  // Play the lid when the food became ready in front of the customer, not every time they look again.
  const show = step === 2 && reveal && !isCalm();
  const at = useBurn(line, order, updatedAt);
  const { index, handlers, pick, setAt } = useRound(scenes.map((item) => item.key).join("\n"), 4.6, step === 2);
  const scene = scenes[Math.min(index, scenes.length - 1)];
  const { kind, photo, done } = scene;
  const words = wordsFor(order, scene, { spot, clock: formatOrderTime });

  useEffect(() => {
    const node = dialog.current, box = from.current?.getBoundingClientRect();
    node.showModal();
    node.focus({ preventScroll: true }); // not the first button, which would open with a focus ring
    document.documentElement.classList.add("blo-open");
    if (box && !isCalm()) node.animate([
      { clipPath: `inset(${box.top}px ${window.innerWidth - box.right}px ${Math.max(0, window.innerHeight - box.bottom)}px ${box.left}px round 24px)` },
      { clipPath: "inset(0 0 0 0 round 0)" },
    ], { duration: 520, easing: "cubic-bezier(.3,.75,.2,1)" });
    return () => document.documentElement.classList.remove("blo-open");
  }, [from]);

  const close = (then) => {
    const node = dialog.current, box = from.current?.getBoundingClientRect();
    const end = () => { node.close(); then(); };
    if (!box || isCalm()) { end(); return; }
    const leaving = node.animate([
      { clipPath: "inset(0 0 0 0 round 0)", opacity: 1 },
      { clipPath: `inset(${box.top}px ${window.innerWidth - box.right}px ${Math.max(0, window.innerHeight - box.bottom)}px ${box.left}px round 24px)`, opacity: .6 },
    ], { duration: 340, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = end;
  };

  // Fire, herbs and confetti move on two canvases, one behind the dish and one in front. The dish itself is a page element.
  const turned = useRef(null), stillKey = isCalm() ? scene.key : "";
  useEffect(() => { turned.current = null; }, [scene.key, order.id]);
  useEffect(() => {
    if (!art) return undefined;
    const calm = isCalm(), root = dialog.current;
    const draw = (front) => (g, t, { width, height, lite }) => {
      const dish = root.querySelector(".blo-dish")?.getBoundingClientRect();
      if (!dish?.width) return;
      if (turned.current == null || turned.current > t) turned.current = t;
      const since = calm || (step === 2 && !show) ? t + SETTLED : t, box = { x: dish.left + dish.width / 2, y: dish.top + dish.height / 2, w: dish.width };
      const s = { ...sceneArt(art, order, { kind, photo, done }), lite, since, turned: calm ? SETTLED : t - turned.current, width, height, reach: Math.min(1, height / 760) };
      drawStage(g, art.art, t, s, box, front);
      if (!front) return;
      const track = line.current?.getBoundingClientRect();
      if (track) spark(g, t, track.left + track.width * at.current, track.top + track.height / 2, 1.15);
      const pan = root.querySelector(".blo-pan");
      if (pan) {
        const { lift, turn, puff } = panPose(t, dish.width, step === 1 && !done ? Math.min(1, s.turned * 1.5) : 0);
        pan.style.transform = `translateY(${lift}px) rotate(${turn}rad)`; pan.lastElementChild.style.transform = `scaleY(${puff})`;
      }
    };
    const still = calm ? 1.4 : null, stops = [play(back.current, draw(false), { still }), play(canvas.current, draw(true), { still })];
    return () => stops.forEach((stop) => stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `order` is a new object with every answer; its id, step and scene say when to start again
  }, [art, step, show, at, order.id, kind, photo, done, stillKey]);

  useEffect(() => {
    const row = pills.current, on = row?.querySelector('[aria-pressed="true"]');
    if (on) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: isCalm() ? "auto" : "smooth" });
  }, [scene.key]);

  const times = [order.createdAt, order.startedAt, order.readyAt].map(formatOrderTime);
  const served = servedOf(order);
  return <dialog ref={dialog} tabIndex={-1} className="blo-stage" data-step={step} data-show={show || undefined} aria-label={`Order ${orderCall(order)}`}
    onCancel={(event) => { event.preventDefault(); close(onClose); }}>
    {step === 2 && <div className="blo-rays" aria-hidden="true" />}
    <canvas ref={back} className="blo-stage-art" aria-hidden="true" />
    <header className="blo-head">
      <div className="blo-orders">{others.length > 1 && others.map((item) => <button key={item.id} type="button" aria-pressed={item.id === order.id} onClick={() => { setAt({ key: "", way: 1 }); onChoose(item.id); }}>{orderCall(item)}</button>)}</div>
      <button type="button" className="blo-icon" aria-label="Back to menu" onClick={() => close(onClose)}><XIcon size={20} weight="bold" /></button>
    </header>
    {step < 2 && <div className="blo-rail" aria-hidden="true"><Ticket order={order} spot={spot} /></div>}
    <div className="blo-hero" {...(scenes.length > 1 && step < 2 ? handlers : {})}>
      {step === 2 ? <div key={order.id} className="blo-served" data-count={Math.max(1, served.length)}>
        <div className="blo-dish">{served.length ? served.map((src) => <Dish key={src} src={src} />) : hasFood(order) && scenes.some((item) => item.kind === "pan") ? <img className="blo-kadhai" src={PICTURES.pan} alt="" /> : <Dish />}</div>
        <div className="blo-lid"><img src={PICTURES.lid} alt="" width="1120" height="788" /></div>
        <i className="blo-flash" />
      </div>
        : kind === "pan" ? <div key={scene.key} className="blo-dish blo-kadhai" aria-hidden="true"><div className="blo-pan"><img src={PICTURES.pan} alt="" /><img src={PICTURES.food} alt="" /></div>{done && <Done />}</div>
          : <div key={`${order.id}${scene.key}`} className="blo-dish" data-kind={kind} data-busy={(step === 1 && !done) || undefined}><Dish src={photo} iron={isOverFire(kind)} />{done && <Done />}</div>}
    </div>
    <canvas ref={canvas} className="blo-stage-art blo-front" aria-hidden="true" />
    <section className="blo-panel" key={`${order.id}${step === 2 ? "ready" : "making"}`}>
      {step === 2 ? <>
        <h2>{words.stage}</h2>
        <div className="blo-pass">
          <div className="blo-pass-top">
            <div><small>Show this at the counter</small><strong>{orderCall(order)}</strong></div>
            <Stamp order={order} />
          </div>
          <div className="blo-pass-place">
            <MapPinIcon size={24} weight="fill" aria-hidden="true" />
            <p><small>Collect from</small><strong>{order.locationName || "The counter"}</strong>{spot && <span>{spot}</span>}</p>
          </div>
        </div>
        {!order.paid && <p className="blo-say">Pay {rupees(order.total)} at the counter</p>}
        <button type="button" className="blo-main" onClick={() => close(onCollected)}><CheckIcon size={19} weight="bold" aria-hidden="true" />I’ve collected it</button>
      </> : <>
        <h2 key={words.stage} className="blo-turn">{words.stage}</h2>
        {scenes.length > 1
          ? <div ref={pills} className="blo-items" role="group" aria-label="Items in this order">{scenes.map((item) => <button key={item.key} type="button" aria-pressed={item.key === scene.key} onClick={() => pick(item.key)}>{item.done && <CheckIcon size={16} weight="bold" aria-label="Ready:" />}{item.name}</button>)}</div>
          : <p className="blo-where">{scene.name || order.locationName}</p>}
        {scenes.some((item) => item.done) && <p className="blo-note">Collect once everything is ready</p>}
        <span ref={line} className="blo-line" data-step={step} style={{ "--burned": burned(order) }} aria-hidden="true"><i /><b /><b /><b /></span>
        <ol className="blo-steps">{["Placed", hasFood(order) ? "Cooking" : "Preparing", "Ready"].map((label, i) => <li key={label} aria-current={i === step ? "step" : undefined}><span>{label}</span><time>{i <= step ? times[i] : i === 2 && order.pickupAt ? formatOrderTime(order.pickupAt) : ""}</time></li>)}</ol>
        <Link to="/orders" className="blo-more">Order details, {itemCount(order)} {itemCount(order) === 1 ? "item" : "items"}</Link>
      </>}
    </section>
  </dialog>;
}

const rupees = (total) => `₹${Number(total || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const Stamp = ({ order }) => <span className="blo-stamp" data-paid={order.paid || undefined}>{order.paid ? "Paid" : "Pay at stall"}</span>;

/** The customer's own photo on a rim, or a carry bag when there is none. */
function Dish({ src, iron }) {
  const [broken, setBroken] = useState(false);
  return <span className="blo-disc" data-iron={iron || undefined}>
    {src && !broken ? <FastImage src={absolute(src)} sizes="260px" alt="" onError={() => setBroken(true)} /> : <HandbagIcon weight="duotone" aria-hidden="true" />}
  </span>;
}

const Done = () => <span className="blo-done"><CheckIcon weight="bold" aria-hidden="true" /></span>;

function Ticket({ order, spot }) {
  const items = order.items || [], shown = items.length > 3 ? items.slice(0, 2) : items;
  return <div className="blo-ticket"><i />
    <div>
      <b>{order.locationName}</b>{spot && <span>{spot}</span>}
      <p><strong>{orderCall(order)}</strong><Stamp order={order} /></p>
      <ul>{shown.map((item, i) => <li key={i}><em>{item.quantity}</em>{item.name}</li>)}{items.length > 3 && <li>+ {items.length - 2} more</li>}</ul>
      <footer><b>Total</b><b>{rupees(order.total)}</b></footer>
    </div>
  </div>;
}
