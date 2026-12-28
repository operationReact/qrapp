import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { Change } from "@/components/partner-onboarding/Suggestions";
import { partnerError } from "@/lib/partnerAdmin";
import { answerProblem, countOf } from "@/lib/partnerSuggestions";
import { answerPartnerSuggestions } from "@/services/partner-service";

const rows = text => Math.min(12, Math.max(4, Math.ceil(text.length / 38) + text.split("\n").length));

/** The super admin answers every suggestion, then signs the new wording for this one partner. */
export function PartnerSuggestions({ partner, invitation, suggestions, onAnswered }) {
  const first = invitation.contactName.trim().split(/\s+/)[0], open = suggestions.filter(item => item.status === "SENT");
  const [answers, setAnswers] = useState({}), [signed, setSigned] = useState(false), [tried, setTried] = useState(false);
  const set = (id, patch) => { setSigned(false); setAnswers(old => ({ ...old, [id]: { ...old[id], ...patch } })); };
  const choose = (item, agree) => set(item.id, { agree, text: answers[item.id]?.text ?? item.oldText ?? item.want, heading: answers[item.id]?.heading ?? "", reply: answers[item.id]?.reply ?? "" });
  const left = open.filter(item => answerProblem(item, answers[item.id])).length, changes = open.some(item => answers[item.id]?.agree);
  const send = useMutation({
    mutationFn: () => answerPartnerSuggestions(partner.id, { signed, answers: open.map(({ id }) => { const { agree, heading, text, reply } = answers[id]; return agree ? { id, agree, heading: heading.trim() || null, text: text.trim() } : { id, agree, reply: reply.trim() }; }) }),
    onSuccess: onAnswered,
  });
  const submit = event => { event.preventDefault(); setTried(true); if (!left && (!changes || signed) && !send.isPending) send.mutate(); };
  return <form className="pa-asks" noValidate onSubmit={submit}>
    <p className="pa-asks-head"><b>{countOf(open.length)}</b><span className={left ? "" : "is-done"}>{left ? `${left} to answer` : "All answered"}</span></p>
    {invitation.ratePercent != null && <p className="kh-note">To change the commission itself, cancel the invitation and send a new one.</p>}
    {open.map(item => { const answer = answers[item.id] || {}, problem = tried && answerProblem(item, answers[item.id]), name = item.heading || "A new point"; return <article key={item.id}>
      <h4>{name}</h4>
      <div className="pa-want"><b>{item.want}</b>{item.why && <span>{item.why}</span>}</div>
      {item.oldText && !answer.agree && <p className="pa-now"><b>Now:</b> {item.oldText}</p>}
      <div className="pa-choice" role="group" aria-label={`Reply to ${name}`}><button type="button" className="is-yes" aria-pressed={answer.agree === true} onClick={() => choose(item, true)}>Agree</button><button type="button" className="is-no" aria-pressed={answer.agree === false} onClick={() => choose(item, false)}>Keep ours</button></div>
      {answer.agree === true && <>{item.part == null && <label>Title of the new point<input type="text" maxLength={70} value={answer.heading} onChange={event => set(item.id, { heading: event.target.value })} /></label>}
        <label>{item.part == null ? "What the agreement will say" : "Change the wording here"}<textarea rows={rows(answer.text)} maxLength={8000} value={answer.text} onChange={event => set(item.id, { text: event.target.value })} /></label></>}
      {answer.agree === false && <label>Tell {first} why<textarea rows={3} maxLength={1000} value={answer.reply} onChange={event => set(item.id, { reply: event.target.value })} /></label>}
      {problem && <p className="pf-bad" role="alert">{problem}</p>}
    </article>; })}
    {changes && <><p className="kh-note">Only {partner.displayName}&apos;s agreement changes. Your agreement for other partners stays the same.</p>
      <label className="pa-sign"><input type="checkbox" checked={signed} onChange={event => setSigned(event.target.checked)} /><span>I&apos;ve read the new wording and sign it for Bro &amp; Bro</span></label></>}
    {tried && !left && changes && !signed && <p className="pf-bad" role="alert">Tick the box to sign the new wording.</p>}
    {send.isError && <p className="kh-error" role="alert">{partnerError(send.error, "Your reply wasn't sent. Try again.")}</p>}
    <button type="submit" className="kh-btn kh-go pa-wide" disabled={send.isPending}>{send.isPending ? "Sending…" : changes ? "Sign and send reply" : "Send reply"}</button>
  </form>;
}
PartnerSuggestions.propTypes = { partner: PropTypes.object.isRequired, invitation: PropTypes.object.isRequired, suggestions: PropTypes.array.isRequired, onAnswered: PropTypes.func.isRequired };

/** What was asked and answered earlier, kept for the record. */
export function PastSuggestions({ suggestions }) {
  const past = suggestions.filter(item => item.status !== "SENT"), agreed = past.filter(item => item.status === "AGREED").length;
  if (!past.length) return null;
  return <details className="pa-past"><summary>{countOf(past.length)} answered, {agreed} agreed</summary>{past.map(item => <article key={item.id}><b>{item.heading || "A new point"}</b><p>Asked: {item.want}</p>{item.status === "AGREED" ? <Change before={item.oldText || ""} after={item.newText} /> : <p>We kept ours: {item.reply}</p>}</article>)}</details>;
}
PastSuggestions.propTypes = { suggestions: PropTypes.array.isRequired };
