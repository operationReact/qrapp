import PropTypes from "prop-types";
import { useState } from "react";
import { ConfettiIcon } from "@phosphor-icons/react";
import { leafOf } from "@/lib/partyOrders";

/** The party date as a calendar leaf, in the colour of the booking's status. */
export function DateLeaf({ order }) {
  const leaf = leafOf(order);
  if (!leaf) return <span className="po-leaf" data-bare><ConfettiIcon size={24} weight="duotone" aria-hidden="true" /></span>;
  return <time className="po-leaf" dateTime={order.eventDateTime} aria-label={`${leaf.weekday} ${leaf.day} ${leaf.month}`}><i>{leaf.month}</i><b>{leaf.day}</b><small>{leaf.weekday}</small></time>;
}
DateLeaf.propTypes = { order: PropTypes.object.isRequired };

/** The dishes as chips, the first few until the rest are asked for. */
export function Dishes({ items, limit = 4 }) {
  const [all, setAll] = useState(false), list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) return null;
  return <ul className="po-dishes" aria-label="Menu">{(all ? list : list.slice(0, limit)).map((name, i) => <li key={`${i}:${name}`}>{name}</li>)}
    {list.length > limit && <li><button type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `+${list.length - limit} more`}</button></li>}</ul>;
}
Dishes.propTypes = { items: PropTypes.array, limit: PropTypes.number };
