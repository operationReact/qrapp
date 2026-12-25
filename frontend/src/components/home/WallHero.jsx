import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { HeartIcon } from "@phosphor-icons/react";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { wallFeedOptions, wallPosts } from "@/services/wall-service";
import useHeroBoard from "./useHeroBoard";
import "@/styles/hero-show.css";
import "@/styles/wall-hero.css";

const DRAWN = ["/wall/birthday.svg", "/wall/feast.svg", "/wall/office.svg"];

function Print({ src, fallback }) {
  const [failed, setFailed] = useState(false);
  return <i className="wh-print"><img src={failed ? fallback : src} alt="" decoding="async" onError={() => setFailed(true)} /></i>;
}
Print.propTypes = { src: PropTypes.string.isRequired, fallback: PropTypes.string.isRequired };

/** Wall of Happiness hero card. It shows the newest real party photos, or drawn ones until there are three. */
export default function WallHero({ rootRef, active, playing, enabled, replayKey, onWall, onParty }) {
  const area = useRef(null), size = useHeroBoard(area), { activeLocationId } = useActiveLocation();
  const posts = wallPosts(useInfiniteQuery(wallFeedOptions(activeLocationId)));
  const photos = DRAWN.map((drawn, i) => posts[i]?.photos[0]?.thumbnailUrl || drawn), loved = posts[0]?.likes || 0;
  return <div ref={rootRef} className="hero-show hero-show-wall campaign-placement-hero" data-motion-scene="wall" data-scene-layout="photo-wall" data-campaign-active={active} data-playing={playing}
    data-animation={enabled ? "LAYERED" : "NONE"} data-has-copy="true" data-placement="HERO">
    <div className="hs-area" ref={area}><div className="hs-board" style={size ? { transform: `translateX(${size.left}px) scale(${size.scale})` } : { visibility: "hidden" }}>
      <div className="wh-prints" aria-hidden="true" key={`${replayKey}:${playing}`}>{photos.map((src, i) => <Print key={`${i}:${src}`} src={src} fallback={DRAWN[i]} />)}
        {loved > 0 && <span className="wh-loved"><HeartIcon size={12} weight="fill" />{loved}</span>}</div>
      <div className="hs-copy campaign-content">
        <h2 className="hs-title campaign-title" aria-label="Wall of Happiness"><span>Wall of</span> <span>Happiness</span></h2>
        <p className="hs-subtitle campaign-subtitle">by Bro &amp; Bro</p>
        <div className="wh-buttons"><button type="button" className="hs-cta campaign-cta" onClick={onWall} disabled={!active} tabIndex={active ? 0 : -1}>Get on the wall</button>
          <button type="button" className="hs-cta wh-second" onClick={onParty} disabled={!active} tabIndex={active ? 0 : -1}>Book a party</button></div>
      </div>
    </div></div>
  </div>;
}
WallHero.propTypes = { rootRef: PropTypes.object, active: PropTypes.bool, playing: PropTypes.bool, enabled: PropTypes.bool, replayKey: PropTypes.number, onWall: PropTypes.func, onParty: PropTypes.func };
