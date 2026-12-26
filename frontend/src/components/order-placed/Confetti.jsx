import PropTypes from "prop-types";
import { useEffect, useImperativeHandle, useRef } from "react";

const COLOURS = ["#ffd23d", "#e8365d", "#2fb4e9", "#fff6e2", "#3fbf7f", "#7a45e6"];
const isCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Paper confetti thrown from a point. It draws only while something is in the air. */
export default function Confetti({ ref }) {
  const canvas = useRef(null), air = useRef([]), frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useImperativeHandle(ref, () => ({
    throwFrom(clientX, clientY, count = 26, power = 1) {
      const node = canvas.current, pen = node?.getContext("2d");
      if (!pen || isCalm()) return;
      const box = node.getBoundingClientRect(), scale = Math.min(2, window.devicePixelRatio || 1);
      if (node.width !== Math.round(box.width * scale) || node.height !== Math.round(box.height * scale)) { node.width = Math.round(box.width * scale); node.height = Math.round(box.height * scale); }
      for (let i = 0; i < count && air.current.length < 220; i++) {
        const angle = -Math.PI / 2 + (Math.random() - .5) * 2.5, speed = (240 + Math.random() * 380) * power;
        air.current.push({ x: clientX - box.left, y: clientY - box.top, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, turn: Math.random() * 6, spin: (Math.random() - .5) * 14, wide: 6 + Math.random() * 6, tall: 9 + Math.random() * 7, colour: COLOURS[i % COLOURS.length], round: i % 4 === 0, age: 0 });
      }
      cancelAnimationFrame(frame.current);
      let before = performance.now();
      const draw = (time) => {
        const step = Math.min(.04, Math.max(0, time - before) / 1000); before = time;
        pen.setTransform(scale, 0, 0, scale, 0, 0); pen.clearRect(0, 0, box.width, box.height);
        air.current = air.current.filter((bit) => {
          bit.age += step; bit.vy += 720 * step; bit.vx *= 1 - 1.3 * step; bit.vy *= 1 - .9 * step; bit.x += bit.vx * step; bit.y += bit.vy * step; bit.turn += bit.spin * step;
          pen.save(); pen.translate(bit.x, bit.y); pen.rotate(bit.turn); pen.scale(1, Math.cos(bit.turn * 1.7)); pen.globalAlpha = Math.min(1, Math.max(0, 3 - bit.age)); pen.fillStyle = bit.colour;
          if (bit.round) { pen.beginPath(); pen.arc(0, 0, bit.wide / 2, 0, 7); pen.fill(); } else pen.fillRect(-bit.wide / 2, -bit.tall / 2, bit.wide, bit.tall);
          pen.restore();
          return bit.age < 3 && bit.y < box.height + 20;
        });
        if (air.current.length) frame.current = requestAnimationFrame(draw); else pen.clearRect(0, 0, box.width, box.height);
      };
      frame.current = requestAnimationFrame(draw);
    },
  }), []);
  return <canvas ref={canvas} className="op-confetti" aria-hidden="true" />;
}
Confetti.propTypes = { ref: PropTypes.object };
