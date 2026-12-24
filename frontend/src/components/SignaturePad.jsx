import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";

const WIDTH = 900, HEIGHT = 300; // Fixed, so a signature looks the same on every phone.

/** Draw a signature with a finger or mouse, or turn a typed name into one. Gives back a PNG data URL, or "" when empty. */
export function SignaturePad({ value, onChange, name, label, invalid, id }) {
  const canvas = useRef(null), last = useRef(null), shown = useRef(null);
  const [empty, setEmpty] = useState(!value);
  const paint = () => { const c = canvas.current.getContext("2d"); c.lineWidth = 7; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = "#14213d"; c.fillStyle = "#14213d"; return c; };
  const wipe = () => canvas.current.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT);
  const give = () => { shown.current = canvas.current.toDataURL("image/png"); setEmpty(false); onChange(shown.current); };

  // Shows a saved signature; what was just drawn here is already on the canvas.
  useEffect(() => {
    if (!value || value === shown.current) return undefined;
    let live = true;
    const image = new Image();
    image.onload = () => { if (!live) return; const c = canvas.current.getContext("2d"), scale = Math.min(WIDTH / image.width, HEIGHT / image.height); c.clearRect(0, 0, WIDTH, HEIGHT); c.drawImage(image, 0, 0, image.width * scale, image.height * scale); shown.current = value; setEmpty(false); };
    image.src = value;
    return () => { live = false; };
  }, [value]);

  const at = event => { const box = canvas.current.getBoundingClientRect(); return [(event.clientX - box.left) * WIDTH / box.width, (event.clientY - box.top) * HEIGHT / box.height]; };
  function start(event) {
    if (event.button > 0) return;
    event.preventDefault();
    canvas.current.setPointerCapture?.(event.pointerId);
    const point = at(event), c = paint();
    c.beginPath(); c.arc(...point, 3.5, 0, Math.PI * 2); c.fill();
    last.current = point; setEmpty(false);
  }
  function move(event) {
    if (!last.current) return;
    const c = paint();
    // Fast strokes arrive several points at a time.
    for (const step of event.nativeEvent.getCoalescedEvents?.() || [event]) { const point = at(step); c.beginPath(); c.moveTo(...last.current); c.lineTo(...point); c.stroke(); last.current = point; }
  }
  const end = () => { if (last.current) { last.current = null; give(); } };
  function clear() { wipe(); shown.current = ""; setEmpty(true); onChange(""); }
  function type() {
    wipe();
    const c = paint(), text = name.trim();
    let size = 130;
    do { c.font = `italic ${size}px "Snell Roundhand", "Segoe Script", "Dancing Script", cursive`; size -= 6; } while (size > 30 && c.measureText(text).width > WIDTH - 80);
    c.textBaseline = "middle"; c.fillText(text, 40, HEIGHT / 2);
    give();
  }

  return <div className="sig">
    <div className={`sig-box ${invalid ? "is-bad" : ""}`}>
      <canvas ref={canvas} id={id} tabIndex={-1} width={WIDTH} height={HEIGHT} role="img" aria-label={`${label}${empty ? ", empty" : ", signed"}`} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      {empty && <span aria-hidden="true">Sign here with your finger</span>}
    </div>
    <div className="sig-acts"><button type="button" disabled={!name?.trim()} onClick={type}>Use my typed name</button><button type="button" disabled={empty} onClick={clear}>Clear</button></div>
  </div>;
}
SignaturePad.propTypes = { value: PropTypes.string, onChange: PropTypes.func.isRequired, name: PropTypes.string, label: PropTypes.string.isRequired, invalid: PropTypes.bool, id: PropTypes.string };
