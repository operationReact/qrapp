import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, PencilSimpleIcon, PlusIcon, TrophyIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { milestoneConfigsOptions } from "@/query/options/milestones";
import { createMilestoneConfig, deleteMilestoneConfig, toggleMilestoneConfig, updateMilestoneConfig } from "@/services/milestone-service";
import { REWARD_STATES, dateText, levelResults, rewardState } from "@/lib/promotions";
import { rupees } from "@/lib/expenseBills";
import { StatusPill } from "./PromotionsPage";
import "@/styles/promotion-form.css";

/** Spending levels, and the personal codes customers earned by reaching them. */
export default function Milestones({ rewards, failed, promotions, now, onOpen }) {
  const queryClient = useQueryClient();
  const { data: levels = [], isLoading, isError, refetch } = useQuery(milestoneConfigsOptions);
  const [editing, setEditing] = useState(null), [state, setState] = useState("all");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-milestone-configs"] });
  const switching = useMutation({ mutationFn: toggleMilestoneConfig, onSuccess: refresh, onError: () => toast.error("That didn't change. Please try again.") });
  const list = (rewards || []).map(r => { const promo = promotions.find(p => p.id === r.promotionId); return { ...r, promo, state: rewardState(r, promo, now) }; });
  const shown = state === "all" ? list : list.filter(r => r.state === state);

  return <>
    <section>
      <div className="pm-head"><h2 className="kh-h">Spend more, earn a code</h2><button type="button" className="kh-btn pm-new" onClick={() => setEditing({})}><PlusIcon weight="bold" />New level</button></div>
      <p className="kh-note">When a customer's completed orders add up to a level, they get their own code. It works once. Levels are the same at every food court.</p>
      {isLoading ? <div className="pm-list"><div className="pm-wait" /><div className="pm-wait" /></div>
        : isError ? <div className="kh-empty"><b>The levels didn't load</b><button type="button" className="kh-link" onClick={() => refetch()}>Try again</button></div>
        : !levels.length ? <div className="kh-empty"><b>No levels yet</b>Add one, for example 5% off after ₹500.</div>
        : <ol className="pm-ladder">{levels.map(level => {
          const got = levelResults(level, rewards);
          return <li key={level.id} data-off={!level.isActive || undefined}>
            <i><TrophyIcon weight="fill" /></i>
            <button type="button" onClick={() => setEditing(level)} aria-label={`Edit ${rupees(level.thresholdAmount)} level`}><b>{rupees(level.thresholdAmount)}</b><span>{Number(level.discountPct)}% off, up to {rupees(level.maxCap)}</span><small>{rewards ? got.earned ? `${got.earned} earned, ${got.used} used${got.given ? `, ${rupees(got.given)} given` : ""}` : "Nobody yet" : `Valid ${level.validityDays} days`}</small></button>
            <PencilSimpleIcon className="pm-pen" aria-hidden />
            <label><span className="sr-only">{rupees(level.thresholdAmount)} level on</span><Switch checked={Boolean(level.isActive)} disabled={switching.isPending && switching.variables === level.id} onCheckedChange={() => switching.mutate(level.id)} /></label>
          </li>;
        })}</ol>}
    </section>

    <section>
      <h2 className="kh-h">Codes customers earned</h2>
      {failed ? <div className="kh-empty">These didn't load. Please try again in a few minutes.</div>
        : !rewards ? <div className="pm-list"><div className="pm-wait" /></div>
        : !list.length ? <div className="kh-empty"><b>Nobody has reached a level yet</b>Codes appear here with the customer and the order they were used on.</div>
        : <>
          <div className="pm-filters" role="group" aria-label="Show codes"><button type="button" aria-pressed={state === "all"} onClick={() => setState("all")}>All <b>{list.length}</b></button>
            {REWARD_STATES.map(([id, name]) => <button key={id} type="button" data-status={id} aria-pressed={state === id} onClick={() => setState(id)}><i />{name} <b>{list.filter(r => r.state === id).length}</b></button>)}</div>
          {shown.length ? <ul className="pm-rows">{shown.map(r => <li key={`${r.userId}-${r.level}`}><button type="button" disabled={!r.promo} onClick={() => onOpen(r.promotionId)}>
            <span className="pm-main"><b>{r.customer}</b><span className="pm-code">{r.code}</span><span>Reached {rupees(r.level)} on {dateText(r.earnedAt, now)}</span></span>
            <span className="pm-end"><StatusPill status={r.state} names={REWARD_STATES} /><span>{r.usedOnOrder ? `saved ${rupees(r.saved)}` : r.promo?.expiresAt ? `until ${dateText(r.promo.expiresAt, now)}` : ""}</span></span><CaretRightIcon weight="bold" />
          </button></li>)}</ul> : <div className="kh-empty">No codes here.</div>}
        </>}
    </section>
    {editing && <LevelForm level={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
  </>;
}
Milestones.propTypes = { rewards: PropTypes.array, failed: PropTypes.bool, promotions: PropTypes.array.isRequired, now: PropTypes.string.isRequired, onOpen: PropTypes.func.isRequired };

const FIELDS = { thresholdAmount: "Enter how much they spend.", discountPct: "Enter a percentage from 1 to 100.", maxCap: "Enter the most you'll give.", validityDays: "Enter a number of days." };
function LevelForm({ level, onClose, onSaved }) {
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(FIELDS).map(k => [k, level ? String(Number(level[k])) : k === "validityDays" ? "30" : ""])));
  const [active, setActive] = useState(level ? Boolean(level.isActive) : true), [tried, setTried] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [asking, setAsking] = useState(false);
  const good = k => Number(form[k]) > 0 && (k !== "discountPct" || Number(form[k]) <= 100) && (k !== "validityDays" || Number.isInteger(Number(form[k])));
  const problem = Object.keys(FIELDS).find(k => !good(k)), spend = Number(form.thresholdAmount), cap = Number(form.maxCap);
  const field = k => ({ id: `level-${k}`, type: "number", min: "1", step: k === "validityDays" ? "1" : "any", inputMode: k === "validityDays" ? "numeric" : "decimal", value: form[k], "aria-invalid": tried && problem === k || undefined, onChange: e => { setError(""); setForm(f => ({ ...f, [k]: e.target.value })); } });
  const note = k => tried && problem === k && <span className="pf-bad">{FIELDS[k]}</span>;
  async function run(work, done) {
    setBusy(true);
    try { await work(); toast.success(done); onSaved(); } catch (e) { setError(e?.response?.data?.error || "That wasn't saved. Please try again."); setBusy(false); }
  }
  function submit(e) {
    e.preventDefault(); setTried(true);
    if (problem) { document.getElementById(`level-${problem}`)?.focus(); return; }
    const data = { ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])), isActive: active };
    run(() => level ? updateMilestoneConfig(level.id, data) : createMilestoneConfig(data), level ? "Level saved" : "Level added");
  }
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="kh kh-sheet pf-level sm:max-w-md">
    <DialogTitle className="kh-title">{level ? `${rupees(level.thresholdAmount)} level` : "New level"}</DialogTitle>
    <form noValidate onSubmit={submit}>
      <div className="pf-grid" style={{ marginTop: 0 }}>
        <label className="kh-field pf-full">Completed orders add up to<span className="pf-money pf-pre"><i>₹</i><input placeholder="500" {...field("thresholdAmount")} /></span>{note("thresholdAmount")}</label>
        <label className="kh-field">They get<span className="pf-money"><input placeholder="5" {...field("discountPct")} /><i>%</i></span>{note("discountPct")}</label>
        <label className="kh-field">Most you'll give<span className="pf-money pf-pre"><i>₹</i><input placeholder="50" {...field("maxCap")} /></span>{note("maxCap")}</label>
        <label className="kh-field pf-full">Days to use the code<input placeholder="30" {...field("validityDays")} />{note("validityDays")}</label>
      </div>
      {!problem && <p className="pf-sum">You give at most {rupees(cap)} to a customer who has spent {rupees(spend)}. That is {Math.round(cap / spend * 1000) / 10}% of what they spent ({rupees(cap)} ÷ {rupees(spend)}).</p>}
      <label className="pf-toggle" style={{ marginTop: 12 }}><span>On<small>Off stops new codes. Codes already earned keep working.</small></span><Switch checked={active} onCheckedChange={v => setActive(Boolean(v))} /></label>
      {error && <p role="alert" className="kh-error">{error}</p>}
      {asking ? <div className="pm-ask"><p>Delete this level? Codes already earned keep working.</p><div><button type="button" className="kh-btn" onClick={() => setAsking(false)}>Keep it</button><button type="button" className="kh-btn kh-danger" disabled={busy} onClick={() => run(() => deleteMilestoneConfig(level.id), "Level deleted")}>Delete</button></div></div>
        : <div className="kh-actions">{level && <button type="button" className="kh-btn kh-danger" onClick={() => setAsking(true)}>Delete</button>}<button type="submit" className="kh-btn kh-go" disabled={busy}>{busy ? "Saving…" : level ? "Save level" : "Add level"}</button></div>}
    </form>
  </DialogContent></Dialog>;
}
LevelForm.propTypes = { level: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
