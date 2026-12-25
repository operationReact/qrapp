import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import "@/styles/search-hint.css";

const HOLD_MS = 2600;

// Changing words inside the empty search bar: Search "Jeera Rice", then the
// next one rolls up. Decoration only; the input keeps its own accessible name.
export default function SearchHint({ hints, paused = false }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (paused || hints.length < 2) return undefined;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = setInterval(() => { if (!document.hidden && !still.matches) setStep((n) => n + 1); }, HOLD_MS);
    return () => clearInterval(timer);
  }, [paused, hints.length]);

  const at = (n) => hints[n % hints.length];
  return (
    <span className="bb-search-hint" aria-hidden="true">
      <span>Search&nbsp;</span>
      <span className="bb-search-hint-window">
        {step > 0 && hints.length > 1 && <span key={`out-${step}`} className="bb-search-hint-out">“{at(step - 1)}”</span>}
        <span key={`in-${step}`} className={step > 0 ? "bb-search-hint-in" : undefined}>“{at(step)}”</span>
      </span>
    </span>
  );
}

SearchHint.propTypes = { hints: PropTypes.arrayOf(PropTypes.string).isRequired, paused: PropTypes.bool };
