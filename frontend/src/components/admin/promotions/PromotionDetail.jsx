import { useState } from "react";
import PropTypes from "prop-types";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { REWARD_STATES, dateText, goalOf, howItWorks, isPersonal, promoStatus, rewardState, ruleParams, timeText } from "@/lib/promotions";
import { rupees } from "@/lib/expenseBills";
import { StatusPill, worthOf } from "./PromotionsPage";

/** One promotion: how it works, what it brought in and the orders behind it. */
export default function PromotionDetail({ promo, now, result, reward, uses, placeName, onClose, onEdit, onSwitch, onDelete, busy }) {
  const [asking, setAsking] = useState(false), [error, setError] = useState(""), [deleting, setDeleting] = useState(false);
  const personal = isPersonal(promo), [big, small] = worthOf(promo), kept = (promo.totalUsed || 0) > 0 || uses.length > 0;
  const state = personal && reward ? rewardState(reward, promo, now) : promoStatus(promo, now);
  async function confirmDelete() { setDeleting(true); const message = await onDelete(); if (message) { setError(message); setDeleting(false); } }
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet pm-sheet sm:max-w-lg">
      <header className="pm-hero" data-goal={personal ? "personal" : goalOf(promo)}>
        <DialogTitle>{promo.code || promo.title}</DialogTitle>
        <p><b>{big}</b> {small}</p><StatusPill status={state} names={personal && reward ? REWARD_STATES : undefined} />
      </header>
      {reward && <Earned reward={reward} promo={promo} now={now} state={state} />}
      <section className="pm-panel"><h3 className="kh-h">How it works</h3>
        <dl className="pm-how">{howItWorks(promo, now, placeName).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{k === "Who" && personal && reward ? `Only ${reward.customer}` : v}</dd></div>)}</dl>
        {promo.description && <p className="kh-note">{promo.description}</p>}
      </section>
      {!personal && <section className="pm-panel"><h3 className="kh-h">Since it began</h3>
        {result ? <dl className="pm-three"><div><dt>Customers</dt><dd>{result.customers}</dd></div><div><dt>They paid</dt><dd>{rupees(result.sales)}</dd></div><div><dt>You gave</dt><dd>{rupees(result.given)}</dd></div></dl> : <p className="kh-note">No completed use yet.</p>}
        {uses.length > 0 && <ul className="pm-lines">{uses.slice(0, 20).map(u => <li key={u.id} data-off={u.status !== "COUNTED" || undefined}><span><b>{u.customer}</b><small>{u.orderNumber} · {dateText(u.placedAt, now)}, {timeText(u.placedAt)}</small></span><span><b>{rupees(u.total)}</b><small>{u.status === "COUNTED" ? `saved ${rupees(u.saved)}` : u.status === "CANCELLED" ? "Cancelled" : "Not paid"}</small></span></li>)}</ul>}
        {uses.length > 20 && <p className="kh-note">The other {uses.length - 20} are in the Orders tab.</p>}
      </section>}
      <footer className="pm-acts">
        {asking ? <div className="pm-ask"><p>{kept ? "Orders have used this, so it stays in your records. Switch it off to stop it." : `Delete ${promo.code || promo.title}? This can't be undone.`}</p>{error && <p role="alert" className="kh-error">{error}</p>}
          <div><button type="button" className="kh-btn" onClick={() => { setAsking(false); setError(""); }}>{kept ? "OK" : "Keep it"}</button>{!kept && <button type="button" className="kh-btn kh-danger" disabled={deleting} onClick={confirmDelete}>Delete</button>}</div></div>
          : <><label className="pm-switch"><Switch checked={Boolean(promo.isActive)} disabled={busy} onCheckedChange={onSwitch} />{promo.isActive ? "On" : "Off"}</label>
            <button type="button" className="kh-btn" onClick={onEdit}><PencilSimpleIcon weight="bold" />Edit</button><button type="button" className="kh-btn kh-danger" aria-label="Delete" onClick={() => setAsking(true)}><TrashIcon weight="bold" /></button></>}
      </footer>
    </DialogContent>
  </Dialog>;
}
PromotionDetail.propTypes = { promo: PropTypes.object.isRequired, now: PropTypes.string.isRequired, result: PropTypes.object, reward: PropTypes.object, uses: PropTypes.array.isRequired, placeName: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onSwitch: PropTypes.func.isRequired, onDelete: PropTypes.func.isRequired, busy: PropTypes.bool };

/** From spending to code to discount, in the order it happened. */
function Earned({ reward, promo, now, state }) {
  const needed = Number(ruleParams(promo, "CUSTOMER")?.minSpend) || 0;
  return <section className="pm-panel"><h3 className="kh-h">How {reward.customer} got it</h3>
    <ol className="pm-story">
      <li data-done><b>Reached {rupees(reward.level)}</b><span>on {dateText(reward.earnedAt, now)}. Completed orders now add up to {rupees(reward.completedSpend)}.</span></li>
      <li data-done={state !== "waiting" || undefined}><b>{state === "waiting" ? "Waiting for the order to be completed" : "Got the code"}</b><span>{state === "waiting" ? `The code opens when completed orders reach ${rupees(needed)}.` : `${promo.code} works once, for ${reward.customer} only.`}</span></li>
      <li data-done={reward.usedOnOrder ? true : undefined}><b>{reward.usedOnOrder ? `Saved ${rupees(reward.saved)}` : state === "ended" ? "Expired without being used" : "Not used yet"}</b><span>{reward.usedOnOrder ? `on order ${reward.usedOnOrder}, ${dateText(reward.usedAt, now)}` : promo.expiresAt ? `${state === "ended" ? "It ended on" : "Valid until"} ${dateText(promo.expiresAt, now)}` : ""}</span></li>
    </ol>
  </section>;
}
Earned.propTypes = { reward: PropTypes.object.isRequired, promo: PropTypes.object.isRequired, now: PropTypes.string.isRequired, state: PropTypes.string.isRequired };
