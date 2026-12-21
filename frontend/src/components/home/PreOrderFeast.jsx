// The dish revealed under the pre-order cloche: a copper handi heaped with saffron dum biryani,
// and a charred paneer tikka skewer in front. Vegetarian so it
// suits every customer. One SVG keeps it sharp at ~95px wide and in the scene's illustrated style.
// Rice grains are generated once with a fixed seed so every render is identical.

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const WHITE = ["#fffdf8", "#fff8ea", "#fdf0d8"];
const SAFFRON = ["#ffb52e", "#f59a1b", "#ffc85a", "#e8811a"];

// Mound of long basmati grains above the handi rim (x 70–170, rim at y 40, peak near y 6).
const GRAINS = (() => {
  const random = seeded(7);
  const grains = [];
  let guard = 0;
  while (grains.length < 230 && guard++ < 6000) {
    const x = 66 + random() * 108;
    const y = 5 + random() * 37;
    const top = 41 - 35 * Math.max(0, 1 - ((x - 120) / 52) ** 2);
    if (y < top + 1.2 || y > 41) continue;
    // Saffron falls in irregular streaks across the white rice, as in dum biryani.
    const streak = Math.sin(x * 0.11 + y * 0.23) + Math.sin(x * 0.047 - y * 0.31) > 0.75;
    const pool = streak ? SAFFRON : WHITE;
    grains.push({
      x: +x.toFixed(1),
      y: +y.toFixed(1),
      r: Math.round(-50 + random() * 100 + (x < 120 ? -15 : 15)),
      c: pool[Math.floor(random() * pool.length)],
      l: +(2.8 + random() * 1.2).toFixed(2),
    });
  }
  // Paint top grains last so the heap reads as layered.
  return grains.sort((a, b) => b.y - a.y);
})();

const TIKKA = [
  { type: "paneer", x: 38, y: 56 },
  { type: "onion", x: 55, y: 55 },
  { type: "paneer", x: 70, y: 54 },
  { type: "capsicum", x: 87, y: 53 },
  { type: "paneer", x: 102, y: 52 },
];

function TikkaPiece({ type, x, y }) {
  if (type === "onion") {
    return (
      <g transform={`translate(${x} ${y}) rotate(-8)`}>
        <path d="M-5 5 C-6 -3 -2 -7 4 -7 C2 -2 2 2 5 6 Z" fill="#c25b86" />
        <path d="M-3 4 C-3.5 -2 -1 -5 3 -5" stroke="#f3c1d6" strokeWidth="1" fill="none" />
      </g>
    );
  }
  if (type === "capsicum") {
    return (
      <g transform={`translate(${x} ${y}) rotate(6)`}>
        <rect x="-5.5" y="-6" width="11" height="11" rx="3" fill="#3e9a3a" />
        <rect x="-5.5" y="-6" width="11" height="4" rx="2" fill="#6cc25a" />
        <path d="M-3 3 l2 -2 M1 3 l2 -3" stroke="#2a6b26" strokeWidth=".9" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y}) rotate(${x % 2 ? 5 : -6})`}>
      {/* Charred tandoori crust, glossy top and a creamy cut face showing it is paneer */}
      <rect x="-7.5" y="-8" width="15" height="15" rx="3.4" fill="url(#bbf-tikka)" />
      <rect x="-7.5" y="1.5" width="15" height="5.5" rx="2.2" fill="#fff1d6" />
      <rect x="-7.5" y="1.5" width="15" height="1.6" fill="#e58a3a" opacity=".55" />
      <ellipse cx="-5" cy="-6" rx="2.6" ry="1.6" fill="#4a1306" opacity=".55" />
      <ellipse cx="5.2" cy="-1.8" rx="2.2" ry="2.6" fill="#4a1306" opacity=".45" />
      <ellipse cx="3" cy="-6.8" rx="1.6" ry="1" fill="#3b0f05" opacity=".6" />
      <ellipse cx="-2" cy="-5.6" rx="3.6" ry="1.1" fill="#ffd9a6" opacity=".85" />
    </g>
  );
}

export default function PreOrderFeast() {
  return (
    <svg className="bb-feast" viewBox="14 0 168 74" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bbf-handi" x1="0" x2="1">
          <stop offset="0" stopColor="#5e2710" />
          <stop offset=".22" stopColor="#b5582a" />
          <stop offset=".42" stopColor="#f0a06a" />
          <stop offset=".52" stopColor="#ffd2a6" />
          <stop offset=".66" stopColor="#c76a35" />
          <stop offset="1" stopColor="#5a240e" />
        </linearGradient>
        <linearGradient id="bbf-brass" x1="0" x2="1">
          <stop offset="0" stopColor="#9a6a22" />
          <stop offset=".4" stopColor="#ffe39a" />
          <stop offset=".6" stopColor="#d9a645" />
          <stop offset="1" stopColor="#8a5c1a" />
        </linearGradient>
        <radialGradient id="bbf-heap" cx="50%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff9ec" />
          <stop offset=".6" stopColor="#ffe2a8" />
          <stop offset="1" stopColor="#e9a03c" />
        </radialGradient>
        <radialGradient id="bbf-tikka" cx="35%" cy="25%" r="85%">
          <stop offset="0" stopColor="#ffa24c" />
          <stop offset=".5" stopColor="#de5a1d" />
          <stop offset=".85" stopColor="#9b2c0c" />
          <stop offset="1" stopColor="#5a1505" />
        </radialGradient>
        <filter id="bbf-soft" x="-10%" y="-15%" width="120%" height="140%">
          <feDropShadow dx="0" dy="1.8" stdDeviation="1.5" floodColor="#5c2c0c" floodOpacity=".38" />
        </filter>
      </defs>

      {/* Porcelain plate with gold rim */}
      <ellipse cx="98" cy="61" rx="82" ry="11.5" fill="#d8ad5c" />
      <ellipse cx="98" cy="60" rx="78" ry="9.8" fill="#fbf6ee" />
      <ellipse cx="102" cy="61.5" rx="62" ry="6" fill="#ece0cc" opacity=".6" />

      {/* Copper handi */}
      <g filter="url(#bbf-soft)">
        <path d="M68 40 C64 50 74 62 120 62 C166 62 176 50 172 40 Z" fill="url(#bbf-handi)" />
        <path d="M78 46 C90 55 150 55 162 46" stroke="#ffd8b0" strokeWidth="1.3" fill="none" opacity=".55" />
        <ellipse cx="120" cy="40.5" rx="53" ry="6" fill="url(#bbf-brass)" />
        <ellipse cx="120" cy="40" rx="49" ry="4.4" fill="#8f4f1c" />
      </g>

      {/* Saffron biryani heaped above the rim */}
      <path d="M71 41 C74 24 96 6 120 6 C144 6 166 24 169 41 C150 45 90 45 71 41 Z" fill="url(#bbf-heap)" />
      {GRAINS.map((g, i) => (
        <ellipse key={i} cx={g.x} cy={g.y} rx={g.l} ry=".95" fill={g.c} transform={`rotate(${g.r} ${g.x} ${g.y})`} />
      ))}
      {/* Golden fried onions, cashews and mint on top */}
      {/* Crisp birista strands and golden cashews */}
      {[[103, 14, 25], [129, 12, -30], [141, 21, 40], [97, 25, -20], [117, 23, 10], [152, 32, -35], [86, 33, 30]].map(([x, y, r]) => (
        <rect key={`o-${x}`} x={x - 2.8} y={y - 0.75} width="5.6" height="1.5" rx=".75" fill="#8a4210" transform={`rotate(${r} ${x} ${y})`} />
      ))}
      {[[112, 16, 20], [134, 28, -25], [93, 30, 10]].map(([x, y, r]) => (
        <path key={`k-${x}`} d={`M${x - 3} ${y + 1} c0 -3.5 4.5 -4.5 6 -1.5 c-1.8 -.6 -3.6 .2 -3.4 2.4 c-.8 .4 -2 .2 -2.6 -.9 Z`} fill="#f3d79c" stroke="#c99a52" strokeWidth=".5" transform={`rotate(${r} ${x} ${y})`} />
      ))}
      {[[122, 8, -25], [108, 21, 30], [146, 30, -15], [84, 34, 20]].map(([x, y, r]) => (
        <g key={`m-${x}`} transform={`rotate(${r} ${x} ${y})`}>
          <path d={`M${x - 4.5} ${y} q4.5 -5 9 0 q-4.5 5 -9 0 Z`} fill="#2e8b3a" />
          <path d={`M${x - 3.5} ${y} h7`} stroke="#a8de8e" strokeWidth=".7" />
        </g>
      ))}
      <ellipse cx="108" cy="14" rx="8" ry="2.2" fill="#ffffff" opacity=".35" />

      {/* Paneer tikka skewer laid across the front */}
      <g filter="url(#bbf-soft)">
        <path d="M24 58.5 L118 50.5" stroke="#cfd3d6" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="120" cy="50.3" r="1.8" fill="#9aa1a6" />
        {TIKKA.map((piece) => <TikkaPiece key={`${piece.type}-${piece.x}`} {...piece} />)}
      </g>
    </svg>
  );
}
