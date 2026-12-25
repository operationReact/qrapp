import PropTypes from "prop-types";
import { useEffect, useRef } from "react";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";

const STEP = 10; // pixels for one unit
const number = value => { const n = parseFloat(value); return Number.isFinite(n) && n > 0 ? n : 0; };
const tidy = text => { const [whole, ...rest] = text.replace(/[^0-9.]/g, "").split("."); return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole; };

/** One number, changed by sliding the ruler, tapping − or +, or typing. Sliding needs no keyboard, so the results stay in view. */
export default function ValueDial({ name, unit, value, max, placeholder, hint, onChange }) {
  const live = useRef({}), drag = useRef(null), glide = useRef(0);
  useEffect(() => { live.current = { value, max, onChange }; });
  useEffect(() => () => cancelAnimationFrame(glide.current), [name]);

  const stop = () => { cancelAnimationFrame(glide.current); drag.current = null; };
  const to = next => {
    if (next <= 0 && parseFloat(live.current.value) < 0) return; // a loss is only shown; sliding up starts from 0
    const { value: now, max: top, onChange: change } = live.current, text = String(Math.max(0, Math.min(top, Math.round(next))));
    if (text === now) return;
    live.current.value = text; // several moves can arrive before React draws the first
    change(text);
  };
  const nudge = by => { stop(); const n = number(live.current.value); to(by > 0 ? Math.floor(n + 1) : Math.ceil(n - 1)); };
  const down = event => {
    stop();
    drag.current = { x: event.clientX, from: number(live.current.value), last: event.clientX, time: event.timeStamp, speed: 0, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = event => {
    const d = drag.current;
    if (!d) return;
    const elapsed = event.timeStamp - d.time;
    if (elapsed > 0) { d.speed = 0.6 * (d.last - event.clientX) / elapsed + 0.4 * d.speed; d.last = event.clientX; d.time = event.timeStamp; }
    if (Math.abs(d.x - event.clientX) >= STEP / 2) d.moved = true; // a plain tap must not round ₹35.50
    if (d.moved) to(d.from + (d.x - event.clientX) / STEP);
  };
  // A flick keeps rolling and slows down, unless the phone asks for less motion.
  const up = event => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || event.type === "pointercancel" || Math.abs(d.speed) < 0.3 || event.timeStamp - d.time > 80 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let at = number(live.current.value), speed = Math.max(-4, Math.min(4, d.speed)), then = performance.now();
    const roll = now => {
      const elapsed = Math.min(40, now - then);
      then = now; at += speed * elapsed / STEP; speed *= 0.994 ** elapsed; to(at);
      if (Math.abs(speed) > 0.05 && at > 0 && at < live.current.max) glide.current = requestAnimationFrame(roll);
    };
    glide.current = requestAnimationFrame(roll);
  };

  // Only the part of the ruler that can be seen is drawn, however large the number.
  const n = number(value), first = Math.max(0, Math.floor(n / 10) * 10 - 40), last = Math.min(Math.max(max, Math.ceil(n / 10) * 10), first + 90);
  const marks = Array.from({ length: Math.floor((last - first) / 10) + 1 }, (_, i) => first + i * 10);
  return <>
    <div className="ip-set">
      <button type="button" aria-label={`Decrease ${name}`} onClick={() => nudge(-1)}><MinusIcon size={18} weight="bold" aria-hidden="true" /></button>
      <label><span>{hint}</span>
        <b>{unit === "₹" && <i aria-hidden="true">₹</i>}<input className="ip-num" type="text" inputMode="decimal" autoComplete="off" aria-label={name} placeholder={placeholder} value={value}
          style={{ width: `${Math.max(2, (value || placeholder).length) * 0.64}em` }}
          onChange={event => { stop(); onChange(tidy(event.target.value)); }} onFocus={event => event.target.select()} />{unit === "%" && <i aria-hidden="true">%</i>}</b></label>
      <button type="button" aria-label={`Increase ${name}`} onClick={() => nudge(1)}><PlusIcon size={18} weight="bold" aria-hidden="true" /></button>
    </div>
    <div className="ip-ruler" aria-hidden="true" data-testid="dial" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div style={{ width: (last - first) * STEP + 2, transform: `translateX(${(first - n) * STEP}px)` }}>{marks.map(mark => <span key={mark} style={{ left: (mark - first) * STEP }}>{mark}</span>)}</div>
    </div>
  </>;
}
ValueDial.propTypes = {
  name: PropTypes.string.isRequired, unit: PropTypes.oneOf(["₹", "%"]).isRequired, value: PropTypes.string.isRequired, max: PropTypes.number.isRequired,
  placeholder: PropTypes.string.isRequired, hint: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired,
};
