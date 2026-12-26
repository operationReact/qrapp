import PropTypes from "prop-types";
import { useRef, useState } from "react";
import FastImage from "@/components/shared/FastImage";
import { baseURL } from "@/services";

const absolute = (url) => (/^https?:/.test(url) ? url : `${baseURL}${url}`);
const FULL = 130; // how far a finger has to go to take the lid right off

/** The golden lid over the customer's own food. Tap it or pull it up to look; it comes off by itself when the food is ready. */
export default function Cloche({ photos, ready, busy, onOpen }) {
  const [chosen, setChosen] = useState(null), [pull, setPull] = useState(null), [touched, setTouched] = useState(false), [failed, setFailed] = useState([]);
  const start = useRef(null), moved = useRef(false);
  const shown = photos.filter((photo) => !failed.includes(photo)).slice(0, 3);
  // What the finger last did, until the food becomes ready: that lifts the lid once more.
  const open = chosen && chosen.ready === Boolean(ready) ? chosen.open : Boolean(ready);
  const set = (next, event) => { setTouched(true); setChosen({ open: next, ready: Boolean(ready) }); if (next && !open) { navigator.vibrate?.(18); onOpen?.(event); } };
  const lift = pull ?? (open ? 1 : 0);
  return <button type="button" className="op-cloche" data-open={open || undefined} data-pulling={pull != null || undefined} data-busy={busy || undefined} data-hint={!touched && !open || undefined}
    style={{ "--lift": lift }} aria-pressed={open} aria-label={open ? "Put the lid back" : "Lift the lid to see your food"}
    onPointerDown={(event) => { start.current = { y: event.clientY, from: open ? 1 : 0 }; moved.current = false; }}
    onPointerMove={(event) => {
      if (!start.current) return;
      const way = start.current.y - event.clientY;
      if (Math.abs(way) < 8 && !moved.current) return;
      if (!moved.current) { moved.current = true; try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the finger is already gone */ } }
      setPull(Math.min(1, Math.max(0, start.current.from + way / FULL)));
    }}
    onPointerUp={(event) => { if (moved.current) set((pull ?? 0) > .4, event); start.current = null; setPull(null); }}
    onPointerCancel={() => { start.current = null; setPull(null); }}
    onClick={(event) => { if (moved.current) { moved.current = false; return; } set(!open, event); }}>
    <i className="op-glow" /><i className="op-tray" />
    <span className="op-food" data-count={shown.length || 1}>
      {shown.length ? shown.map((photo) => <span key={photo} className="op-plate"><FastImage src={absolute(photo)} alt="" sizes="220px" onError={() => setFailed((all) => [...all, photo])} /></span>)
        : <img className="op-pan" src="/live-order/kadhai.webp" alt="" />}
    </span>
    <span className="op-steam"><i /><i /><i /></span>
    <span className="op-lid"><img src="/live-order/lid.webp" alt="" draggable="false" /></span>
  </button>;
}
Cloche.propTypes = { photos: PropTypes.arrayOf(PropTypes.string).isRequired, ready: PropTypes.bool, busy: PropTypes.bool, onOpen: PropTypes.func };
