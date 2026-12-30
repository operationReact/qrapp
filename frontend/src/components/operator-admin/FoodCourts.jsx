import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, PaperPlaneTiltIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Choice, Sheet } from "@/components/exclusive/Parts";
import { CYCLES } from "@/lib/operatorAdmin";
import { KINDS, kindOf, openInvite, PAID, workspaceError } from "@/lib/operatorWorkspace";
import { OPERATORS_KEY, saveFoodCourt } from "@/services/operating-model-service";
import { Ready } from "./Ask";

/** Every food court, by who runs it. */
export function FoodCourts({ query, invites, onOpen }) {
  return <Ready query={query} what="Food courts">{rows => !rows.length ? <p className="xm-none"><b>No food courts yet</b>Add one in Locations first.</p> : <section className="fco-stack" aria-label="Food courts">{Object.entries(KINDS).map(([kind, title]) => {
    const list = rows.filter(place => kindOf(place) === kind);
    return list.length > 0 && <div key={kind} className="fco-stack"><h3>{title}<small>{list.length}</small></h3><ul className="fco-cards">{list.map(place => { const invite = place.active && kind !== "operator" && openInvite(place, invites); return <li key={place.id} data-kind={kind}><button type="button" className="fco-row" onClick={() => onOpen(place.id)}><span><b>{place.name}</b>
      <small>{kind === "operator" ? `${place.operatorName}, ${(PAID[place.settlementCycle] || "payment days not set").toLowerCase()}` : invite ? `${invite.legalName || invite.businessName} is invited` : kind === "off" ? "Customers can't order here" : kind === "ours" ? "We keep the profit" : "Choose who runs it"}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button></li>; })}</ul></div>;
  })}</section>}</Ready>;
}
FoodCourts.propTypes = { query: PropTypes.object.isRequired, invites: PropTypes.array.isRequired, onOpen: PropTypes.func.isRequired };

/** Who runs one food court, and how often they are paid. */
export function FoodCourtSheet({ place, operators, invites, onInvite, onClose }) {
  const client = useQueryClient(), [model, setModel] = useState(place.operatingModel || ""), [operatorId, setOperatorId] = useState(place.operatorId ? String(place.operatorId) : ""), [cycle, setCycle] = useState(place.settlementCycle || "WEEKLY");
  const theirs = model === "OPERATOR_MANAGED", ready = model === "SELF_OPERATED" || (theirs && operatorId && cycle), wasTheirs = place.operatingModel === "OPERATOR_MANAGED", leaves = wasTheirs && (!theirs || operatorId !== String(place.operatorId)), invite = openInvite(place, invites);
  const same = model === place.operatingModel && (!theirs || (operatorId === String(place.operatorId) && cycle === place.settlementCycle));
  const save = useMutation({ mutationFn: () => saveFoodCourt(place.id, { operatingModel: model, operatorId: theirs ? Number(operatorId) : null, settlementCycle: theirs ? cycle : null, expectedRevisionId: place.revisionId ?? null }), onSuccess: () => { toast.success("Saved"); client.invalidateQueries({ queryKey: OPERATORS_KEY }); client.invalidateQueries({ queryKey: ["item-pricing"] }); onClose(); } });
  return <Sheet title={place.name} note={place.active ? "Who runs this food court" : "This food court is turned off. You can still choose who will run it."} onClose={onClose} busy={save.isPending}><form onSubmit={event => { event.preventDefault(); if (ready && !same) save.mutate(); }}><div className="xm-body">
    <Choice label="Who runs it" value={model} options={[["SELF_OPERATED", "Bro & Bro"], ["OPERATOR_MANAGED", "An operator"]]} onChange={setModel} />
    {model === "SELF_OPERATED" && <p className="xm-soft">We run it ourselves and keep the profit.</p>}
    {theirs && <><fieldset className="fco-pick"><legend>Operator</legend>{operators.map(row => <label key={row.id}><input type="radio" name="operator" value={row.id} checked={operatorId === String(row.id)} onChange={() => setOperatorId(String(row.id))} /><span><b>{row.legalName}</b><small>{row.contactName || row.contactPhone}</small></span></label>)}{!operators.length && <p className="xm-soft">No operators yet.</p>}</fieldset>
      {!wasTheirs && place.active && <button type="button" className="xm-add" onClick={onInvite}><PaperPlaneTiltIcon weight="fill" aria-hidden="true" />Invite someone new</button>}
      <div className="xm-field"><span>They are paid</span><Choice label="They are paid" value={cycle} options={Object.entries(CYCLES)} onChange={setCycle} /></div></>}
    {leaves && <p className="fco-warn"><b>{place.operatorName} stops running {place.name}.</b> Their login for this food court is turned off when you save. Money you already owe them stays in Settlements.</p>}
    {!leaves && invite && !same && <p className="fco-warn"><b>{invite.legalName || invite.businessName} has an open invitation.</b> It stops working when you save. Cancel it and invite them again.</p>}
    {!same && <p className="xm-soft">Orders already placed don&apos;t change.</p>}
    {save.isError && <p role="alert" className="xm-wrong">{workspaceError(save.error, "It wasn't saved. Try again.")}</p>}</div>
    <footer><button type="submit" data-go disabled={!ready || same || save.isPending}>{save.isPending ? "Saving…" : "Save"}</button></footer></form></Sheet>;
}
FoodCourtSheet.propTypes = { place: PropTypes.object.isRequired, operators: PropTypes.array.isRequired, invites: PropTypes.array.isRequired, onInvite: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
