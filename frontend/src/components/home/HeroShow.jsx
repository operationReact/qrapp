import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { CaretRightIcon } from "@phosphor-icons/react";
import { mountHeroShow } from "./heroShowScenes";
import "@/styles/hero-show.css";

const BOARD = { width: 360, height: 183 };

// Party Orders and Combo Deals hero cards. The words and button are ordinary
// page content; the moving picture behind them is decoration.
export default function HeroShow({ kind, rootRef, active, playing, enabled, replayKey, title, subtitle, ctaLabel, onAction, onArtworkError }) {
  const area = useRef(null), host = useRef(null), copy = useRef(null), show = useRef(null);
  const [size, setSize] = useState(null);
  // Cards that aren't on screen wait, so they never slow the first screen down.
  const [due, setDue] = useState(active);
  useEffect(() => {
    if (due) return undefined;
    const timer = setTimeout(() => setDue(true), active ? 0 : 2500);
    return () => clearTimeout(timer);
  }, [active, due]);

  useEffect(() => {
    const node = area.current;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h) return;
      const scale = Math.min(w / BOARD.width, h / BOARD.height);
      setSize((old) => (old && Math.abs(old.scale - scale) < .001 && old.left === (w - BOARD.width * scale) / 2 ? old : { scale, left: (w - BOARD.width * scale) / 2, wide: w > BOARD.width * scale * 1.25 }));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    return () => observer?.disconnect();
  }, []);

  const ready = (due || active) && Boolean(size), wide = Boolean(size?.wide), failed = useRef(onArtworkError);
  useEffect(() => { failed.current = onArtworkError; });
  useEffect(() => {
    if (!ready) return undefined;
    const mounted = mountHeroShow(host.current, kind, { wide, copy: [...copy.current.children], onArtworkError: () => failed.current?.() });
    show.current = mounted;
    return () => { show.current = null; mounted.destroy(); };
  }, [ready, kind, wide]);
  useEffect(() => {
    if (!ready) return;
    if (playing) show.current?.play();
    else show.current?.settle();
  }, [ready, playing, replayKey, kind, wide]);

  const words = title.split(" ");
  return (
    <div ref={rootRef} className={`hero-show hero-show-${kind} campaign-placement-hero`} data-motion-scene={kind} data-scene-layout={kind === "party" ? "party-gathering" : "combo-roll"} data-campaign-active={active} data-playing={playing} data-animation={enabled ? "LAYERED" : "NONE"} data-has-copy="true" data-placement="HERO">
      <div className="hs-area" ref={area}>
        <div className="hs-board" style={size ? { transform: `translateX(${size.left}px) scale(${size.scale})` } : { visibility: "hidden" }}>
          <div className="hs-art" ref={host} aria-hidden="true" />
          <div className="hs-copy campaign-content" ref={copy}>
            <h2 className="hs-title campaign-title" aria-label={title}><span>{words[0]}</span> <span>{words.slice(1).join(" ")}</span></h2>
            <p className="hs-subtitle campaign-subtitle">{subtitle}</p>
            <button type="button" className="hs-cta campaign-cta" onClick={onAction} disabled={!active} tabIndex={active ? 0 : -1}>{ctaLabel}<CaretRightIcon weight="bold" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

HeroShow.propTypes = {
  kind: PropTypes.oneOf(["party", "combo"]).isRequired,
  rootRef: PropTypes.object,
  active: PropTypes.bool,
  playing: PropTypes.bool,
  enabled: PropTypes.bool,
  replayKey: PropTypes.number,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  ctaLabel: PropTypes.string,
  onAction: PropTypes.func,
  onArtworkError: PropTypes.func,
};
