import PropTypes from "prop-types";
import { useMemo } from "react";
import { FLAGS } from "@/lib/partyOrders";
import { confetti, pictureOf, sceneOf } from "@/lib/celebrations";
import "@/styles/celebrations.css";

/** The moving drawing for an event. `still` is for work screens with many of them. */
export function EventScene({ event, scene = sceneOf(event), still = false }) {
  return <picture className="cl-scene"><source media="(prefers-reduced-motion: reduce)" srcSet={`/party/still/${scene}.svg`} /><img src={`/party/${still ? "still/" : ""}${scene}.svg`} alt="" /></picture>;
}
EventScene.propTypes = { event: PropTypes.string, scene: PropTypes.string, still: PropTypes.bool };

/** Four flags on a string; those already reached are coloured. */
export function PartyFlags({ step }) {
  return <ol className="cl-flags" aria-label="Booking progress">{FLAGS.map((label, i) => <li key={label} data-up={i < step || undefined} aria-current={i === step - 1 ? "step" : undefined}><i aria-hidden="true" />{label}</li>)}</ol>;
}
PartyFlags.propTypes = { step: PropTypes.number.isRequired };

export function Confetti({ count, reach }) {
  const bits = useMemo(() => confetti(count, reach), [count, reach]);
  return <span className="cl-confetti" aria-hidden="true">{bits.map((bit) => <i key={bit.key} data-colour={bit.colour} data-tall={bit.tall || undefined} style={{ "--x": `${bit.x}px`, "--y": `${bit.y}px` }} />)}</span>;
}
Confetti.propTypes = { count: PropTypes.number, reach: PropTypes.number };

const dishesOf = (order) => (Array.isArray(order.menuItems) ? order.menuItems : []).filter(Boolean);
/** What is being cooked, with its picture. */
export function FoodRow({ order, children }) {
  const dishes = dishesOf(order), guests = order.numberOfPeople, first = dishes.find((dish) => !pictureOf(dish).endsWith("dish.svg")) || dishes[0];
  return <div className="cl-food"><img src={pictureOf(first)} alt="" /><div><strong>{dishes.length === 1 ? dishes[0] : dishes.length ? `${dishes.length} dishes` : "The food"}{guests ? ` for ${guests}` : ""}</strong>{children}</div></div>;
}
FoodRow.propTypes = { order: PropTypes.object.isRequired, children: PropTypes.node };
