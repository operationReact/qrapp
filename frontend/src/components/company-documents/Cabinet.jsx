const FOLDERS = [["#1f4e9c", "#3a6cc0"], ["#0f6b50", "#1f8a6a"], ["#f0c97a", "#ffe3a6"], ["#d90f35", "#f04a68"], ["#6b3fa0", "#8b5fc2"]];

/** An open drawer of coloured folders with a gold lock. The folders come up once when the page opens. */
export function Cabinet() {
  return <svg className="cd-cabinet" viewBox="0 0 240 190" aria-hidden="true">
    <path d="M18 96h204v94H18z" fill="#2b050f" />
    {FOLDERS.map(([front, paper], n) => <g key={front} className="cd-folder" style={{ animationDelay: `${n * 90}ms` }} transform={`translate(${n * 9} ${n * 13})`}>
      <path d={`M${34 + n * 26} 30h34l6 9h${108 - n * 26}v90H34V39h${n * 26}z`} fill={front} />
      <path d="M42 48h132v6H42z" fill={paper} /><path d="M42 60h92v5H42z" fill={paper} opacity=".6" />
    </g>)}
    <path d="M10 112h220a6 6 0 0 1 6 6v72H4v-72a6 6 0 0 1 6-6z" fill="#8f1230" />
    <path d="M10 112h220a6 6 0 0 1 6 6v3H4v-3a6 6 0 0 1 6-6z" fill="#b01a3e" />
    <rect x="88" y="122" width="64" height="24" rx="5" fill="#fbf3ec" /><path d="M97 131h46v3H97zM97 137h30v3H97z" fill="#c9a9b0" />
    <g className="cd-lock"><path d="M110 163v-5a10 10 0 0 1 20 0v5" fill="none" stroke="#f0c97a" strokeWidth="4.5" /><rect x="104" y="161" width="32" height="24" rx="5" fill="#f0c97a" /><circle cx="120" cy="171" r="3" fill="#4d0b1c" /></g>
  </svg>;
}
