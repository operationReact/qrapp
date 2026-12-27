import PropTypes from "prop-types";

/** Windows in an order that looks random but never changes. */
const tower = (x, y, width, columns, rows) => Array.from({ length: columns * rows }, (_, n) => ({ x: x + 7.5 + (n % columns) * ((width - 12) / columns), y: y + 10 + Math.floor(n / columns) * ((186 - y) / rows), w: (width - 12) / columns - 3, h: (186 - y) / rows - 4.5 }));
const WINDOWS = [...tower(44, 64, 104, 5, 9), ...tower(208, 30, 108, 5, 11)].map((box, n) => ({ ...box, order: (n * 37 + 11) % 100, warm: ["#f6cf83", "#ffe3a8", "#f0bd66"][(n * 7) % 3] }));
const LIT = [16, 26, 38, 50, 66, 94], LAMPS = [52, 98, 144, 216, 262, 308], COUNTERS = [[34, "#0f5b47"], [138, "#d90f35"], [242, "#0f5b47"]], TABLES = [62, 128, 232, 298];
const CONFETTI = [[24, 60, 20, "#f0c97a"], [66, 24, 60, "#d90f35"], [120, 40, 10, "#fff"], [168, 14, 40, "#f0c97a"], [196, 58, 75, "#d90f35"], [250, 12, 15, "#fff"], [332, 34, 50, "#f0c97a"], [344, 92, 30, "#d90f35"], [14, 118, 70, "#fff"], [176, 100, 20, "#f0c97a"]];

const Person = ({ x, y, color, standing }) => <><circle cx={x} cy={y} r="5" fill="#4a2512" /><path d={`M${x - 7} ${y + 22}v-9a7 7 0 0 1 14 0v9z`} fill={color} />{standing && <path d={`M${x - 5} ${y + 21}h4V325h-4zM${x + 1} ${y + 21}h4V325h-4z`} fill="#2b1a1d" />}</>;
Person.propTypes = { x: PropTypes.number, y: PropTypes.number, color: PropTypes.string, standing: PropTypes.bool };

/**
 * The partner's building, coming to life as they go through the steps:
 * 0 the plan in gold lines, 1 lights, 2 tables, 3 counters, 4 staff and a ribbon across the door, 5 ribbon cut and open.
 */
export function Building({ stage, label }) {
  const on = step => `pb-part ${stage >= step ? "is-on" : ""}`;
  return <svg className={`pb ${stage >= 5 ? "is-open" : ""}`} viewBox="0 0 360 328" preserveAspectRatio="xMidYMax meet" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs><linearGradient id="pb-room" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe7b0" /><stop offset="1" stopColor="#eeb964" /></linearGradient><clipPath id="pb-front"><path d="M0 0h360v328H0z" /></clipPath></defs>
    <path d="M0 170h30v158H0zM22 140h26v188H22zM318 150h24v178h-24zM336 176h24v152h-24zM160 120h34v208h-34z" fill="#5a1326" />
    <path d="M32 72h12v134H32zM316 38h12v168h-12z" fill="#430917" />
    <path d="M44 64h104v142H44zM208 30h108v176H208z" fill="#7a2138" />
    <path d="M75 54h35v10H75zM90 38h2v16h-2zM240 20h37v10h-37zM255 4h2v16h-2z" fill="#6a1a2f" />
    {WINDOWS.map((box, n) => <rect key={n} className="pb-window" x={box.x} y={box.y} width={box.w} height={box.h} rx="1" style={{ fill: box.order < LIT[stage] ? box.warm : "#4f0e20", transitionDelay: `${box.order * 6}ms` }} />)}
    <path d="M12 196h336v132H12z" fill="#8b2a42" /><path d="M12 196h336v4H12z" fill="#a84059" /><path d="M20 218h320v110H20z" fill="#2c0610" />
    <g className={`pb-part ${stage === 0 ? "is-on" : ""}`} fill="none" stroke="#f0c97a" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
      {COUNTERS.map(([x]) => <path key={x} d={`M${x} 247h84v10h-84zM${x + 4} 257h76v17h-76zM${x} 274h84v24h-84z${[9, 33, 57].map(d => `M${x + d} 263h16M${x + d} 268h10`).join("")}`} />)}
      {TABLES.map(x => <path key={x} d={`M${x - 14} 304h28M${x} 304v18M${x - 6} 323h12M${x - 27} 310h10M${x - 22} 310v13M${x + 17} 310h10M${x + 22} 310v13`} />)}
      {LAMPS.map(x => <path key={x} d={`M${x} 218v13M${x - 7} 238a7 7 0 0 1 14 0z`} />)}
    </g>
    <g className={on(1)}><path d="M20 218h320v110H20z" fill="url(#pb-room)" /><path d="M20 314h320v14H20z" fill="#c98f45" />
      {LAMPS.map(x => <g key={x}><path d={`M${x} 218v13`} stroke="#5b2a12" strokeWidth="1.4" /><path d={`M${x - 7} 238a7 7 0 0 1 14 0z`} fill="#8f1230" /><circle cx={x} cy="239" r="2.4" fill="#fff6dc" /></g>)}</g>
    <g className={on(3)}>{COUNTERS.map(([x, color]) => <g key={x}><rect x={x} y="247" width="84" height="10" rx="2" fill={color} /><path d={`M${x + 4} 257h76v17h-76z`} fill="#fff3d2" /><path d={[9, 33, 57].map(d => `M${x + d} 262h18M${x + d} 267h12`).join("")} stroke="#b98a4b" strokeWidth="2.2" /><rect x={x} y="274" width="84" height="24" rx="2" fill={color} /><path d={`M${x} 274h84v3.4h-84z`} fill="#fff" opacity=".35" /></g>)}</g>
    <g className={on(4)}>{[62, 180, 288].map(x => <Person key={x} x={x} y={256} color="#fff" />)}</g>
    <g className={on(2)}>{TABLES.map(x => <path key={x} d={`M${x - 14} 303h28v3h-28zM${x - 1.2} 305h2.4v18h-2.4zM${x - 6} 322h12v2h-12zM${x - 27} 309h10v2.4h-10zM${x - 23} 311h2v12h-2zM${x + 17} 309h10v2.4h-10zM${x + 21} 311h2v12h-2z`} fill="#6b3216" />)}</g>
    <g className={on(5)}>{[[40, "#1f4596"], [84, "#e9a23a"], [106, "#4b3a8b"], [210, "#0f5b47"], [254, "#f4f1ff"], [320, "#1f4596"]].map(([x, color]) => <Person key={x} x={x} y={288} color={color} />)}<Person x={150} y={280} color="#e9a23a" standing /><Person x={168} y={282} color="#4b3a8b" standing /></g>
    <path d="M20 218h2v110h-2zM126 218h2v110h-2zM232 218h2v110h-2zM338 218h2v110h-2z" fill="#a84059" />
    <text x="180" y="212.5" textAnchor="middle" fontWeight="600" fontSize="10.5" fill="#f0c97a">Food court by Bro &amp; Bro</text>
    <g clipPath="url(#pb-front)"><g className={`pb-ribbon ${stage >= 4 ? "is-on" : ""}`}>
      <g className="pb-left"><path d="M10 276h171v15H10z" fill="#d90f35" /><path d="M10 276h171v2.5H10zM10 288.500h171v2.5H10z" fill="#ff4d6d" opacity=".55" /><path d="M178 283c-18-27-46-25-44-5 2 17 28 14 44 5z" fill="#e8214a" stroke="#a00a26" /><path d="M178 288l-22 38 12-3 6 5 10-38z" fill="#c30d30" /></g>
      <g className="pb-right"><path d="M179 276h171v15H179z" fill="#d90f35" /><path d="M179 276h171v2.5H179zM179 288.500h171v2.5H179z" fill="#ff4d6d" opacity=".55" /><path d="M182 283c18-27 46-25 44-5-2 17-28 14-44 5z" fill="#e8214a" stroke="#a00a26" /><path d="M182 288l22 38-12-3-6 5-10-38z" fill="#c30d30" /><rect x="171" y="274" width="18" height="19" rx="5" fill="#f0355a" stroke="#a00a26" /></g>
    </g></g>
    {stage >= 5 && <g className="pb-confetti">{CONFETTI.map(([x, y, turn, color], n) => <g key={n} transform={`translate(${x} ${y}) rotate(${turn})`}><rect width="4" height="7" rx="1" fill={color} style={{ animationDelay: `${300 + n * 60}ms` }} /></g>)}</g>}
  </svg>;
}
Building.propTypes = { stage: PropTypes.number.isRequired, label: PropTypes.string };
