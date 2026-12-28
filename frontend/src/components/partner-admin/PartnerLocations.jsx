import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, MapPinIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { adminLocationsOptions } from "@/query/options/management";
import { assignmentProblem, assignmentText, locationChoices, partnerError, plainDate, todayInIndia } from "@/lib/partnerAdmin";
import { assignPartnerLocation, removePartnerLocation } from "@/services/partner-service";

/** The partner's locations first, then every other open location with its own Assign button. */
export function PartnerLocations({ partner, links }) {
  const queryClient = useQueryClient();
  const all = useQuery(adminLocationsOptions({ status: "ACTIVE", size: 100 }));
  const [choice, setChoice] = useState(null), [removing, setRemoving] = useState(null), [showPast, setShowPast] = useState(false), [adding, setAdding] = useState(false);
  const { mine, open, past } = locationChoices(all.data || [], links, partner.id), off = partner.status !== "ACTIVE";
  const refresh = () => [["partner", partner.id], ["partners"], ["admin", "locations"], ["admin", "locations-page"]].forEach(queryKey => queryClient.invalidateQueries({ queryKey }));
  const assign = useMutation({
    mutationFn: ({ location, type, from, to }) => assignPartnerLocation(partner.id, { locationId: Number(location.id), relationshipType: type, effectiveFrom: from || null, effectiveTo: to || null }),
    onSuccess: (_, { location }) => { setChoice(null); setAdding(false); refresh(); toast.success(`${location.name} assigned`); },
  });
  const remove = useMutation({
    mutationFn: link => removePartnerLocation(partner.id, link.id),
    onSuccess: (_, link) => { setRemoving(null); refresh(); toast.success(`${link.locationName} removed`); },
  });
  const pick = location => { assign.reset(); setRemoving(null); setChoice({ location, type: location.otherMain ? "SECONDARY" : "PRIMARY", from: "", to: "" }); };
  const problem = choice && assignmentProblem({ ...choice, otherMain: choice.location.otherMain }), set = patch => setChoice(current => ({ ...current, ...patch }));

  return <>
    {mine.length > 0 ? <ul className="as-cards">{mine.map(link => <li key={link.id}>
      <div className="kh-row as-wrap"><span className="kh-mark"><MapPinIcon weight="fill" /></span><span className="kh-main"><span className="kh-name">{link.locationName}</span><span className="kh-sub">{assignmentText(link)}</span></span>
        {removing !== link.id && <button type="button" className="kh-btn" aria-label={`Remove ${link.locationName}`} disabled={remove.isPending} onClick={() => { remove.reset(); setChoice(null); setRemoving(link.id); }}>Remove</button>}</div>
      {removing === link.id && <div className="pa-open"><p className="kh-note">The partner&apos;s team will stop seeing {link.locationName}. You can assign it again later.</p>
        {remove.isError && <p role="alert" className="kh-error">{partnerError(remove.error, "It wasn't removed. Try again.")}</p>}
        <div className="iv-duo"><button type="button" className="kh-btn" disabled={remove.isPending} onClick={() => setRemoving(null)}>Keep it</button><button type="button" className="kh-btn kh-danger" disabled={remove.isPending} onClick={() => remove.mutate(link)}>{remove.isPending ? "Removing…" : "Remove location"}</button></div></div>}
    </li>)}</ul> : <p className="kh-empty"><b>No locations yet</b>Assign one below so this partner can see its orders and reports.</p>}

    {mine.length > 0 && !off && <button type="button" className="pa-more" aria-expanded={adding} onClick={() => { setChoice(null); setAdding(!adding); }}><PlusIcon weight="bold" />Assign another location</button>}
    {!mine.length && <h3 className="kh-h">Assign a location</h3>}
    {mine.length > 0 && !adding && !off ? null : off ? <p className="kh-note">This partner is turned off. Turn it on with the power button at the top to assign locations.</p>
      : all.isPending ? <p className="kh-note" role="status">Loading locations…</p>
        : all.isError ? <p className="kh-error" role="alert">Locations couldn&apos;t be loaded. <button type="button" className="kh-link" onClick={() => all.refetch()}>Try again</button></p>
          : !open.length ? <p className="kh-note">This partner already has every open location.</p>
            : <ul className="as-cards">{open.map(location => { const chosen = choice?.location.id === location.id; return <li key={location.id}>
              <div className="kh-row as-wrap"><span className="kh-mark pa-free"><MapPinIcon /></span><span className="kh-main"><span className="kh-name">{location.name}</span><span className="kh-sub">{location.otherMain ? `Main partner: ${location.otherMain}` : "No main partner yet"}</span></span>
                {!chosen && <button type="button" className="kh-btn pa-go" aria-label={`Assign ${location.name}`} disabled={assign.isPending} onClick={() => pick(location)}>Assign</button>}</div>
              {chosen && <form className="pa-open" onSubmit={e => { e.preventDefault(); if (!problem && !assign.isPending) assign.mutate(choice); }}>
                {location.otherMain ? <p className="kh-note">{location.otherMain} is the main partner here, so this one joins as an additional partner.</p>
                  : <div className="pf-seg" role="group" aria-label="Partner type">{[["PRIMARY", "Main partner"], ["SECONDARY", "Additional"]].map(([type, label]) => <button key={type} type="button" aria-pressed={choice.type === type} onClick={() => set({ type })}>{label}</button>)}</div>}
                <details className="kh-more"><summary>{`Starts ${plainDate(choice.from) || "today"}, ${choice.to ? `ends ${plainDate(choice.to)}` : "no end date"}`}<CaretRightIcon weight="bold" /></summary><div className="pa-dates"><label className="kh-field">Starts<input type="date" value={choice.from} onChange={e => set({ from: e.target.value })} /></label><label className="kh-field">Ends<input type="date" min={choice.from || todayInIndia()} value={choice.to} onChange={e => set({ to: e.target.value })} /></label></div></details>
                {problem && <p role="alert" className="kh-error">{problem}</p>}
                {assign.isError && <p role="alert" className="kh-error">{partnerError(assign.error, "It wasn't assigned. Try again.")}</p>}
                <div className="iv-duo"><button type="button" className="kh-btn" disabled={assign.isPending} onClick={() => setChoice(null)}>Cancel</button><button type="submit" className="kh-btn kh-go" disabled={Boolean(problem) || assign.isPending}>{assign.isPending ? "Assigning…" : "Assign location"}</button></div>
              </form>}
            </li>; })}</ul>}

    {past.length > 0 && <div><button type="button" className="kh-link" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>{showPast ? "Hide" : "Show"} past locations ({past.length})</button>
      {showPast && <ul className="as-cards">{past.map(link => <li key={link.id}><div className="kh-row as-wrap"><span className="kh-main"><span className="kh-name">{link.locationName}</span><span className="kh-sub">{assignmentText(link)}</span></span></div></li>)}</ul>}</div>}
  </>;
}
PartnerLocations.propTypes = { partner: PropTypes.object.isRequired, links: PropTypes.array.isRequired };
