import { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { between, PAGE_FILMS, pose, POSES, sceneMarkup, VIEW } from "@/lib/partnerScene";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The two buildings. A new `scene` moves smoothly from the last one; a `film` plays once and stays on its last picture. */
export function PartnerScene({ scene, film, theme, label }) {
  const svg = useRef(null), last = useRef(null), key = JSON.stringify(theme || {});
  useEffect(() => { svg.current.innerHTML = sceneMarkup(JSON.parse(key)); if (last.current) pose(svg.current, last.current, JSON.parse(key)); }, [key]);
  useEffect(() => {
    const colours = JSON.parse(key), show = at => { last.current = at; pose(svg.current, at, colours); }, end = film ? PAGE_FILMS[film].at(PAGE_FILMS[film].length + 4) : POSES[scene], from = last.current;
    if (still() || (!film && !from)) { show(end); return undefined; }
    const length = film ? PAGE_FILMS[film].length : colours.even ? 1.3 : .9;
    let frame, began;
    const tick = now => {
      began ??= now;
      const t = (now - began) / 1000;
      show(t >= length ? end : film ? PAGE_FILMS[film].at(t) : between(from, end, t / length));
      if (t < length) frame = requestAnimationFrame(tick);
    };
    show(film ? PAGE_FILMS[film].at(0) : from);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [scene, film, key]);
  return <svg ref={svg} className="ps" data-scene={film || scene} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
PartnerScene.propTypes = { scene: PropTypes.oneOf(Object.keys(POSES)), film: PropTypes.oneOf(Object.keys(PAGE_FILMS)), theme: PropTypes.object, label: PropTypes.string };
