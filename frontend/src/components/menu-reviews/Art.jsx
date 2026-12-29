/** A menu sheet and the price tag that hangs off it. */
export const Art = () => <svg className="ps mr-art" viewBox="0 0 200 170" aria-hidden="true">
  <path d="M22 18a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v152H22z" fill="#fbf3ec" /><path d="M22 18a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v18H22z" fill="#0f6b50" /><path d="M36 20h48v6H36z" fill="#fff" opacity=".85" />
  {[50, 74, 98, 122, 146].map((y, n) => <g key={y}><path d={`M36 ${y}h${[46, 38, 52, 34, 44][n]}v6H36z`} fill="#c9a9b0" /><path d={`M108 ${y}h22v6h-22z`} fill={n === 1 ? "#d90f35" : "#0f6b50"} /></g>)}
  <g className="mr-tag"><path d="M116 77c14-10 26-8 34 4" fill="none" stroke="#f0c97a" strokeWidth="3" /><path d="m146 80 34 10 10 42-40 12-18-38z" fill="#f0c97a" /><circle cx="151" cy="91" r="4.5" fill="#4d0b1c" /><text x="163" y="127" textAnchor="middle" fontSize="25" fontWeight="700" fill="#4d0b1c" transform="rotate(-16 163 119)">₹</text></g>
</svg>;
