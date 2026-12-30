import { useState } from "react";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { inviteError } from "@/lib/operatorAdmin";
import { answerProblem, changeOf, countOf } from "@/lib/partnerSuggestions";
import { OPERATORS_KEY } from "@/services/operating-model-service";
import { answerOperatorSuggestions, getOperatorSuggestions } from "@/services/operator-onboarding-service";
import { Check, Field, Go, Ready, Sheet } from "./Parts";
import { useSave, Wrong } from "./Sheets";

const one = PropTypes.object.isRequired, action = PropTypes.func.isRequired, nameOf = item => item.heading || "A new point";
const asksOptions = id => ({ queryKey: [...OPERATORS_KEY, "suggestions", id], queryFn: () => getOperatorSuggestions(id) });

/** Every suggestion gets an answer: agree and change the wording, or keep ours and say why. Then the new wording is signed for this operator alone. */
export function AnswerSheet({ person, onMade, onClose }) {
  const { invite } = person, first = (invite.contactName || "them").trim().split(/\s+/)[0], asks = useQuery(asksOptions(invite.id)), open = (asks.data || []).filter(item => item.status === "SENT");
  const [answers, setAnswers] = useState({}), [signed, setSigned] = useState(false), [tried, setTried] = useState(false);
  const set = (id, patch) => { setSigned(false); setAnswers(old => ({ ...old, [id]: { ...old[id], ...patch } })); }, choose = (item, agree) => set(item.id, { agree, text: answers[item.id]?.text ?? item.oldText ?? item.want, heading: answers[item.id]?.heading ?? "", reply: answers[item.id]?.reply ?? "" });
  const left = open.filter(item => answerProblem(item, answers[item.id])).length, changes = open.some(item => answers[item.id]?.agree);
  const send = useSave(() => answerOperatorSuggestions(invite.id, { signed, answers: open.map(({ id }) => { const { agree, heading, text, reply } = answers[id]; return agree ? { id, agree, heading: heading.trim() || null, text: text.trim() } : { id, agree, reply: reply.trim() }; }) }),
    { after: made => { onMade(made); if (made.sent) toast.success(`Reply emailed to ${invite.email}`); else toast.error("Your reply is saved, but the email didn't go out. Copy the link or share it on WhatsApp."); }, onClose });
  return <Sheet title={`${first}'s suggestions`} note={asks.isSuccess ? `${countOf(open.length)}, ${left ? `${left} to answer` : "all answered"}` : undefined} onClose={onClose} busy={send.isPending} onSubmit={() => { setTried(true); if (open.length && !left && (!changes || signed)) send.mutate(); }} footer={<Go disabled={!open.length} pending={send.isPending}>{changes ? "Sign and send reply" : "Send reply"}</Go>}>
    <Ready query={asks} what="Suggestions">{() => <>
      {!open.length && <p className="fco-note">Nothing is waiting for a reply.</p>}
      {open.map(item => { const answer = answers[item.id] || {}, problem = tried && answerProblem(item, answers[item.id]), name = nameOf(item); return <article key={item.id} className="fco-card fco-asked" aria-label={name}>
        <b>{name}</b><div className="fco-want"><b>{item.want}</b>{item.why && <span>{item.why}</span>}</div>
        {item.oldText && !answer.agree && <div><small className="fco-soft">What it says now</small><div className="fco-now" tabIndex={0} role="region" aria-label={`What ${name} says now`}>{item.oldText}</div></div>}
        <div className="fco-seg" role="group" aria-label={`Reply to ${name}`}><button type="button" aria-pressed={answer.agree === true} onClick={() => choose(item, true)}>Agree</button><button type="button" aria-pressed={answer.agree === false} onClick={() => choose(item, false)}>Keep ours</button></div>
        {answer.agree === true && <>{item.part == null && <Field label="Title of the new point" maxLength={70} value={answer.heading} onChange={event => set(item.id, { heading: event.target.value })} />}
          <Field label={item.part == null ? "What the agreement will say" : "Change the wording here"}><textarea rows={5} maxLength={8000} value={answer.text} onChange={event => set(item.id, { text: event.target.value })} /></Field></>}
        {answer.agree === false && <Field label={`Tell ${first} why`}><textarea rows={3} maxLength={1000} value={answer.reply} onChange={event => set(item.id, { reply: event.target.value })} /></Field>}
        {problem && <p role="alert" className="fco-wrong">{problem}</p>}</article>; })}
      {changes && <><p className="fco-soft">Only {person.name}&apos;s agreement changes. It stays the same for other operators.</p><Check checked={signed} onChange={setSigned}>I&apos;ve read the new wording and sign it for BRO&amp;BRO HOSPITALITY LLP</Check></>}
      {tried && !left && changes && !signed && <p role="alert" className="fco-wrong">Tick the box to sign the new wording.</p>}
      <Wrong change={send} say={inviteError} text="Your reply wasn't sent. Try again." /></>}</Ready></Sheet>;
}
AnswerSheet.propTypes = { person: one, onMade: action, onClose: action };

/** What was asked and answered earlier, kept for the record. */
export function AnsweredSheet({ row, onClose }) {
  const asks = useQuery(asksOptions(row.id));
  return <Sheet title="Suggestions and replies" onClose={onClose}><Ready query={asks} what="Suggestions">{rows => <>{rows.filter(item => item.status !== "SENT").map(item => { const yes = item.status === "AGREED", change = yes && item.oldText && changeOf(item.oldText, item.newText); return <article key={item.id} className="fco-card fco-asked">
    <div className="fco-head"><b>{nameOf(item)}</b><i className="fco-pill" data-tone={yes ? "live" : "invited"}>{yes ? "Agreed" : "Kept ours"}</i></div><div className="fco-want">{item.want}</div>
    {!yes ? <p className="fco-soft">You replied: {item.reply}</p> : <p className="fco-change">{change ? <>{change.lead}{change.removed && <><del>{change.removed}</del> </>}{change.added && <><ins>{change.added}</ins> </>}{change.tail}</> : <ins>{item.newText}</ins>}</p>}</article>; })}</>}</Ready></Sheet>;
}
AnsweredSheet.propTypes = { row: one, onClose: action };
