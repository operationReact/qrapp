import PropTypes from "prop-types";
import { useState } from "react";
import { HourglassMediumIcon, PaperPlaneTiltIcon } from "@phosphor-icons/react";
import ValueDial from "@/components/admin/ValueDial";
import { rupees } from "@/lib/expenseBills";
import { dishPay, isWaiting, numbersChanged } from "@/lib/dishPay";
import "@/styles/item-pricing.css";
import "@/styles/dish-pay.css";

/** One dish for someone who doesn't set prices: they give what it costs and the profit they want, and see what they receive. */
export default function DishPay({ form, dish, onCost, onProfit, failed }) {
  const [picked, setPicked] = useState("cost");
  const pay = dishPay(dish, form.estimatedCost, form.targetProfit), waiting = isWaiting(dish), changed = numbersChanged(dish, form.estimatedCost, form.targetProfit);
  const numbers = [
    { key: "cost", name: "Making cost", unit: "₹", value: form.estimatedCost, max: 10000, change: onCost },
    { key: "profit", name: "Your profit", unit: "%", value: form.targetProfit, max: 1000, change: onProfit },
  ];
  const now = numbers.find(number => number.key === picked);
  return <div className="ip" data-testid="dish-pay">
    {failed && <p className="ip-note" role="status">What you receive now could not be loaded. Close this and try again.</p>}
    <div className="ip-card ip-main">
      <div className="ip-tiles" role="group" aria-label="Number to change">{numbers.map(({ key, name, unit, value }) => <button key={key} type="button" aria-pressed={key === picked} onClick={() => setPicked(key)}>
        <span>{name}</span><strong>{value === "" ? "Set" : unit === "₹" ? `₹${value}` : `${value}%`}</strong></button>)}</div>
      <ValueDial key={now.key} name={now.name} unit={now.unit} value={now.value} max={now.max} placeholder="50"
        hint={now.key === "profit" ? "Slide or type, % of making cost" : "Slide, or tap to type"} onChange={value => now.change({ target: { value } })} />
      <div className="dp-get" aria-live="polite" data-loss={pay?.profit < 0 || undefined}>{pay ? <>
        <p>{pay.exact ? "You receive" : "We aim to credit you"}</p><strong>{rupees(pay.receives)}</strong><p>for each one sold, after all deductions</p>
        <div className="dp-bar" aria-hidden="true"><i style={{ flexGrow: pay.cost }} /><i style={{ flexGrow: Math.max(0, pay.profit) }} /></div>
        <dl><div><dt>Making cost</dt><dd>{rupees(pay.cost)}</dd></div><div><dt>{pay.profit < 0 ? "Loss" : "Profit"}</dt><dd>{rupees(Math.abs(pay.profit))}</dd></div></dl>
      </> : <p>Set the making cost and your profit to see what you receive.</p>}</div>
    </div>
    {waiting && !changed ? <p className="dp-next" data-waiting><HourglassMediumIcon weight="fill" /><span><b>Waiting for Bro &amp; Bro</b>{dish.receives == null ? "The dish goes on the menu once they approve it." : `Until they approve it, you receive ${rupees(dish.receives)} for each one sold.`}</span></p>
      : (changed || !dish) && <p className="dp-next"><PaperPlaneTiltIcon weight="fill" /><span><b>{dish ? "Bro & Bro checks this change" : "Bro & Bro checks new dishes"}</b>{dish?.receives != null ? "Nothing changes on the menu until they approve it." : "It goes on the menu once they approve it."}</span></p>}
  </div>;
}
DishPay.propTypes = {
  form: PropTypes.shape({ estimatedCost: PropTypes.string, targetProfit: PropTypes.string }).isRequired,
  dish: PropTypes.object, onCost: PropTypes.func.isRequired, onProfit: PropTypes.func.isRequired, failed: PropTypes.bool,
};
