import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";

/** A coupon under gold foil: rub it off, or use the button. */
export default function ScratchCode({ code, onCopy, copied, onWin }) {
  const foil = useRef(null), last = useRef(null), [won, setWon] = useState(false);
  useEffect(() => {
    const node = foil.current, pen = node?.getContext("2d");
    if (!pen) return;
    const { width, height } = node.getBoundingClientRect(), scale = Math.min(2, window.devicePixelRatio || 1);
    node.width = width * scale; node.height = height * scale; pen.scale(scale, scale);
    const gold = pen.createLinearGradient(0, 0, width, height);
    [["#f7d892", 0], ["#c98a2c", .3], ["#ffe9b0", .5], ["#b9791f", .72], ["#f7d892", 1]].forEach(([colour, at]) => gold.addColorStop(at, colour));
    pen.fillStyle = gold; pen.fillRect(0, 0, width, height);
    pen.fillStyle = "#4a2a06"; pen.font = '700 16px "Instrument Sans",system-ui,sans-serif'; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText("Scratch here", width / 2, height / 2);
  }, []);
  const win = (event) => { if (won) return; setWon(true); navigator.vibrate?.([30, 40, 60]); onWin?.(event); };
  const rub = (event) => {
    if (!last.current || won) return;
    const node = foil.current, pen = node.getContext("2d"), box = node.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    pen.globalCompositeOperation = "destination-out"; pen.lineWidth = 34; pen.lineCap = "round"; pen.beginPath(); pen.moveTo(last.current.x, last.current.y); pen.lineTo(x + .1, y); pen.stroke();
    last.current = { x, y };
  };
  const check = (event) => {
    if (!last.current || won) return;
    last.current = null;
    const node = foil.current, { data } = node.getContext("2d").getImageData(0, 0, node.width, node.height);
    let clear = 0, all = 0;
    for (let i = 3; i < data.length; i += 4 * 40) { all += 1; if (data[i] < 40) clear += 1; }
    if (clear / all > .38) win(event);
  };
  return <div className="op-scratch" data-won={won || undefined}>
    <div className="op-foil"><strong aria-hidden={!won}>{code}</strong>
      <canvas ref={foil} aria-hidden="true" onPointerDown={(event) => { const box = event.currentTarget.getBoundingClientRect(); last.current = { x: event.clientX - box.left, y: event.clientY - box.top }; try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the finger is already gone */ } rub(event); }} onPointerMove={rub} onPointerUp={check} onPointerCancel={check} /></div>
    {won ? <button type="button" onClick={() => onCopy(code)}>{copied === code ? <CheckIcon weight="bold" /> : <CopyIcon weight="bold" />}{copied === code ? "Copied" : "Copy"}</button> : <button type="button" onClick={win}>Show it</button>}
  </div>;
}
ScratchCode.propTypes = { code: PropTypes.string.isRequired, onCopy: PropTypes.func.isRequired, copied: PropTypes.string, onWin: PropTypes.func };
