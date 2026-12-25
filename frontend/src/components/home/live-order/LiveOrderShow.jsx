import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "@tanstack/react-router";
import { CheckIcon, MapPinIcon, XIcon } from "@phosphor-icons/react";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { spotOf } from "@/lib/foodCourtIdentity";
import { smallImage } from "@/lib/smallImage";
import { baseURL } from "@/services";
import { formatOrderTime } from "@/components/orders/orderPresentation";
import { burned, hasShown, inOrderOfInterest, itemCount, markShown, orderCall, showFor, stepOf, wordsFor } from "@/lib/liveOrder";
import { drawBar, drawIntro, drawStage, INTRO_SECONDS, loadShow, plateOf, play, ticketOf } from "./scenes";
import "@/styles/live-order.css";

const CALM = "(prefers-reduced-motion: reduce)";
const isCalm = () => window.matchMedia(CALM).matches;
// Far enough into any scene that everything has arrived: used when nothing may move, or the reveal was already seen.
const SETTLED = 60;
const absolute = (url) => (!url ? null : /^https?:/.test(url) ? url : `${baseURL}${url}`);

const loadPhoto = (src) => new Promise((resolve) => {
  const attempt = (url, next) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => (next ? attempt(next) : resolve(null)); image.src = url; };
  const small = smallImage(src, 1024); // One photo, drawn large on a sharp screen: use the biggest copy.
  attempt(small, small === src ? null : src);
});

/** Art for this order: shared pictures, its ticket, and its own photo when the show needs one. */
function useArt(order, spot) {
  const [ready, setReady] = useState(null);
  const { kind, photo } = useMemo(() => showFor(order), [order]);
  const signature = JSON.stringify([order.id, order.paid, order.total, order.items, spot]);
  useEffect(() => {
    let live = true;
    Promise.all([loadShow(), photo ? loadPhoto(absolute(photo)) : null, document.fonts?.load?.('700 15px "Instrument Sans"')]).then(([art, image]) => {
      if (!live) return;
      setReady({
        id: order.id, art, plate: image ? plateOf(image, kind) : null, kind: photo && !image ? "lid" : kind,
        ticket: ticketOf({ place: order.locationName || "Your order", spot, call: orderCall(order), items: order.items || [], total: order.total, paid: order.paid }),
      });
    }).catch(() => { /* No pictures: the words and the number still show. */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the signature covers every field the ticket prints
  }, [signature, photo, kind]);
  return ready?.id === order.id ? ready : null;
}

export default function LiveOrderShow({ orders, updatedAt }) {
  const [closed, setClosed] = useState([]); // also kept on the phone, so they stay closed after a restart
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(null); // null, or {reveal: whether to play the big moment}
  const waiting = useMemo(() => inOrderOfInterest(orders).filter((order) => !closed.includes(order.id) && !hasShown(order.id, "closed")), [orders, closed]);
  const order = waiting.find((item) => item.id === chosen) || waiting[0];

  // Leave room so the bar never hides the end of the page.
  useEffect(() => {
    if (!order) return undefined;
    document.documentElement.dataset.liveOrder = "true";
    return () => { delete document.documentElement.dataset.liveOrder; };
  }, [order]);

  if (!order) return null;
  const close = () => { markShown(order.id, "closed"); setOpen(null); setChosen(null); setClosed((ids) => [...ids, order.id]); };
  if (order.status === "CANCELLED") return createPortal(<CancelledBar order={order} onClose={close} />, document.body);
  return createPortal(
    <LiveOrder key={order.id} order={order} updatedAt={updatedAt} others={waiting.filter((item) => stepOf(item) >= 0)} open={open} onOpen={(next) => { if (!next) setChosen(null); setOpen(next); }}
      onChoose={(id) => { setChosen(id); setOpen({ reveal: false }); }} onCollected={close} />, document.body);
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

/** True when a pop-up is open or the customer is typing: not the time to take over the screen. */
const isBusy = () => Boolean(document.querySelector('[role="dialog"],[role="alertdialog"],dialog[open]')) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");

function LiveOrder({ order, updatedAt, others, open, onOpen, onChoose, onCollected }) {
  const { availableLocations } = useActiveLocation();
  const spot = spotOf(availableLocations?.find((item) => String(item.id) === String(order.locationId)));
  const art = useArt(order, spot);
  const step = stepOf(order);
  const words = wordsFor(order, { spot, clock: formatOrderTime });
  const bar = useRef(null);
  // The ticket flies in once, for an order just placed on this phone.
  const [intro, setIntro] = useState(() => !isCalm() && step < 2 && !hasShown(order.id, "ticket") && Date.now() - Date.parse(order.createdAt) < 15 * 60e3);

  useEffect(() => { markShown(order.id, "ticket"); }, [order.id]);
  useEffect(() => {
    if (!intro || art) return undefined;
    const giveUp = setTimeout(() => setIntro(false), 5000); // a slow network must not hide the order
    return () => clearTimeout(giveUp);
  }, [intro, art]);
  useEffect(() => {
    if (step !== 2 || !art || intro || hasShown(order.id, "reveal")) return undefined;
    const announce = () => {
      if (document.hidden) return;
      markShown(order.id, "reveal");
      if (isCalm() || (!open && isBusy())) return; // the gold bar still says it is ready
      navigator.vibrate?.([70, 50, 130]);
      onOpen({ reveal: true });
    };
    announce();
    document.addEventListener("visibilitychange", announce, { once: true });
    return () => document.removeEventListener("visibilitychange", announce);
  }, [step, art, intro, order.id, open, onOpen]);

  return <>
    {intro && art && <Intro art={art} bar={bar} onDone={() => setIntro(false)} />}
    {!intro && <Bar ref={bar} order={order} art={art} step={step} words={words} updatedAt={updatedAt} more={others.length - 1} onOpen={() => onOpen({ reveal: false })} />}
    {open && <Stage order={order} art={art} step={step} words={words} spot={spot} updatedAt={updatedAt} others={others} reveal={open.reveal} from={bar}
      onClose={() => onOpen(null)} onChoose={onChoose} onCollected={onCollected} />}
    <p className="sr-only" role="status">{`Order ${orderCall(order)}: ${words.bar} ${step === 2 ? `Collect from ${order.locationName || ""} ${spot}` : ""}`}</p>
  </>;
}

function Bar({ ref, order, art, step, words, updatedAt, more, onOpen }) {
  const canvas = useRef(null);
  const line = useRef(null);
  const at = useBurn(line, order, updatedAt);
  useEffect(() => {
    if (!art) return undefined;
    const calm = isCalm();
    return play(canvas.current, (g, t, { width, height, lite }) => {
      const track = line.current;
      g.translate(0, height - 84);
      drawBar(g, art.art, t, { ...art, step, lite, since: calm ? SETTLED : t, spark: track ? { x: track.offsetLeft + track.offsetWidth * at.current, y: track.offsetTop + track.offsetHeight / 2 } : { x: width, y: 0 } });
    }, { fps: 24, still: calm ? 1.4 : null });
  }, [art, step, at]);
  return <button ref={ref} type="button" className="blo-bar" data-step={step} onClick={onOpen} aria-label={`Order ${orderCall(order)}. ${words.bar}. ${words.sub}. Open`}>
    <canvas ref={canvas} className="blo-bar-art" aria-hidden="true" />
    <strong className="blo-bar-title">{words.bar}</strong>
    <span className="blo-bar-number">{orderCall(order)}</span>
    <span className="blo-bar-sub">{words.sub}{more > 0 && <em>+{more} more</em>}</span>
    {step < 2 && <span ref={line} className="blo-line" data-step={step} aria-hidden="true"><i /><b /><b /><b /></span>}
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

function Intro({ art, bar, onDone }) {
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
  }, [art, bar]);
  return <canvas ref={canvas} className="blo-intro" aria-hidden="true" />;
}

const STEPS = ["Placed", "Cooking", "Ready"];

function Stage({ order, art, step, words, spot, updatedAt, others, reveal, from, onClose, onChoose, onCollected }) {
  const dialog = useRef(null), canvas = useRef(null), head = useRef(null), panel = useRef(null), line = useRef(null);
  const [openedAt] = useState(step);
  // Play the lid when the food became ready in front of the customer, not every time they look again.
  const show = step === 2 && (reveal || openedAt < 2) && !isCalm();
  const at = useBurn(line, order, updatedAt);

  useEffect(() => {
    const node = dialog.current, box = from.current?.getBoundingClientRect();
    node.showModal();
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

  useEffect(() => {
    if (!art) return undefined;
    const calm = isCalm();
    return play(canvas.current, (g, t, { width, height, lite }) => {
      const top = head.current?.getBoundingClientRect().bottom ?? 60, bottom = panel.current?.getBoundingClientRect().top ?? height * .6, track = line.current?.getBoundingClientRect();
      const unit = clampUnit(width, height), w = width / unit;
      g.scale(unit, unit);
      drawStage(g, art.art, t, { ...art, step, lite, since: calm || (step === 2 && !show) ? t + SETTLED : t, spark: track ? { x: (track.left + track.width * at.current) / unit, y: (track.top + track.height / 2) / unit } : { x: -99, y: -99 } },
        { w, h: height / unit, top: top / unit, bottom: bottom / unit });
    }, { still: calm ? 1.4 : null });
  }, [art, step, show, at]);

  const times = [order.createdAt, order.startedAt, order.readyAt].map(formatOrderTime);
  const middle = ["pan", "tawa"].includes(showFor(order).of || showFor(order).kind) ? STEPS[1] : "Preparing";
  return <dialog ref={dialog} className="blo-stage" data-step={step} data-show={show || undefined} aria-label={`Order ${orderCall(order)}`}
    onCancel={(event) => { event.preventDefault(); close(onClose); }}>
    <canvas ref={canvas} className="blo-stage-art" aria-hidden="true" />
    <header ref={head} className="blo-head">
      <div className="blo-orders">{others.length > 1 && others.map((item) => <button key={item.id} type="button" aria-pressed={item.id === order.id} onClick={() => onChoose(item.id)}>{orderCall(item)}</button>)}</div>
      <button type="button" className="blo-icon" aria-label="Back to menu" onClick={() => close(onClose)}><XIcon size={20} weight="bold" /></button>
    </header>
    <section ref={panel} className="blo-panel" key={step === 2 ? "ready" : "making"}>
      <h2>{words.stage}</h2>
      {step === 2 ? <>
        <p className="blo-number">{orderCall(order)}</p>
        <div className="blo-court">
          <img src="/live-order/court.webp" alt="" width="860" height="430" />
          <p><MapPinIcon size={17} weight="fill" aria-hidden="true" />{spot || order.locationName}</p>
        </div>
        <p className="blo-say">{order.paid ? "Show this number at the counter" : `Pay ₹${Number(order.total || 0).toLocaleString("en-IN")} at the counter and show this number`}</p>
        <button type="button" className="blo-main" onClick={() => close(onCollected)}><CheckIcon size={19} weight="bold" aria-hidden="true" />I’ve collected it</button>
      </> : <>
        <p className="blo-where">{[order.locationName, spot].filter(Boolean).join(", ")}</p>
        <span ref={line} className="blo-line" data-step={step} aria-hidden="true"><i /><b /><b /><b /></span>
        <ol className="blo-steps">{STEPS.map((label, i) => <li key={label} aria-current={i === step ? "step" : undefined}><span>{i === 1 ? middle : label}</span><time>{i <= step ? times[i] : i === 2 && order.pickupAt ? formatOrderTime(order.pickupAt) : ""}</time></li>)}</ol>
        <Link to="/orders" className="blo-more">Order details, {itemCount(order)} {itemCount(order) === 1 ? "item" : "items"}</Link>
      </>}
    </section>
  </dialog>;
}

const clampUnit = (width, height) => Math.max(.8, Math.min(width / 360, height / 640, 1.35));
