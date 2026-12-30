import { useState } from "react";
import PropTypes from "prop-types";
import { CheckIcon, ConfettiIcon, GiftIcon } from "@phosphor-icons/react";
import { DISHES, operatorPay, rupees } from "@/lib/operatorOnboarding";
import "@/styles/operator-journey.css";

const Slide = ({ label, value, shown, min, max, step, onChange }) => <label className="oj-slide"><span>{label}<b>{shown}</b></span><input type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown} style={{ "--at": `${(value - min) / (max - min) * 100}%` }} onChange={event => onChange(Number(event.target.value))} /></label>;
Slide.propTypes = { label: PropTypes.string, value: PropTypes.number, shown: PropTypes.string, min: PropTypes.number, max: PropTypes.number, step: PropTypes.number, onChange: PropTypes.func };

/** The operator's money for one dish. They move the two numbers they decide; nothing else is part of the sum. */
export function PayExample() {
  const [[cost, percent], setDish] = useState([DISHES[0][1], DISHES[0][2]]);
  const { making, profit, credited } = operatorPay(cost, percent);
  return <div className="oj-pay">
    <div className="oj-dishes" role="group" aria-label="Try a dish">{DISHES.map(([name, dishCost, dishPercent]) => <button key={name} type="button" aria-pressed={cost === dishCost && percent === dishPercent} onClick={() => setDish([dishCost, dishPercent])}>{name}</button>)}</div>
    <div className="oj-sum" aria-live="polite">
      <p>We aim to credit you</p><strong>{rupees(credited)}</strong><span>final amount for each one sold, after all deductions</span>
      <div className="oj-bar" aria-hidden="true"><i style={{ flexGrow: making }} /><i style={{ flexGrow: profit }} /></div>
      <dl><div><dt>Making cost</dt><dd>{rupees(making)}</dd></div><div><dt>Your profit</dt><dd>{rupees(profit)}</dd></div></dl>
    </div>
    <Slide label="What it costs you to make" value={cost} shown={rupees(cost)} min={5} max={300} step={5} onChange={value => setDish([value, percent])} />
    <Slide label="Profit you expect" value={percent} shown={`${percent}%`} min={0} max={200} step={5} onChange={value => setDish([cost, value])} />
    <p className="oj-day">Sell 50 in a day and that&apos;s <b>{rupees(operatorPay(cost, percent).credited * 50)}</b> for you.</p>
  </div>;
}

const COVERED = ["Bro & Bro’s charges", "GST on the food", "Online payment charges"];
/** What an agreement offers beyond the operator's own items. Older agreements don't have it. */
export const hasExtras = terms => /^\d+\. Party orders/im.test(terms || "") && /^\d+\. (Extra income from Bro & Bro products|Bro & Bro Exclusive Products)/m.test(terms || "");
export function ExtraIncome() {
  return <section className="oj-extra"><h2>Two more ways to earn</h2>
    <div className="is-main"><GiftIcon weight="duotone" /><div><h3>Bro &amp; Bro products</h3><p>We sell our own products at your food court and share a part of the profit with you. The app shows your share of each product before it goes on sale.</p><b>Nothing to buy or manage. You only hand them to the customer.</b></div></div>
    <div><ConfettiIcon weight="duotone" /><div><h3>Party orders</h3><p>We ask you for a price on large orders for events. You&apos;re free to say no.</p></div></div>
  </section>;
}
/** Who decides what, in the fewest words. The full agreement says the same. */
export function PayRules({ terms }) {
  const extras = hasExtras(terms);
  return <>
    <section className="oj-covered"><h2>Not taken from your amount</h2><ul>{COVERED.map(name => <li key={name}><CheckIcon weight="bold" />{name}</li>)}</ul><p>These are already covered in the selling price. You don&apos;t have to work them out.</p></section>
    {extras && <ExtraIncome />}
    <section className="oj-who"><div><h2>You tell us</h2><p>Making cost</p><p>Expected profit</p></div><div><h2>Bro &amp; Bro decides</h2><p>The menu</p><p>The selling price</p></div></section>
    {extras ? <p className="oj-aim"><b>We approve each item first.</b> If a cost or profit looks high, we ask you why in the app. Once approved, what you receive for each one sold is fixed.</p>
      : <p className="oj-aim"><b>We&apos;ll try to give you the profit you expect on every item.</b> It&apos;s our aim, not a guarantee, because the price must also suit customers.</p>}
  </>;
}
PayRules.propTypes = { terms: PropTypes.string };
