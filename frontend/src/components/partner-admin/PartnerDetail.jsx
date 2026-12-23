import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, PencilSimpleIcon, PowerIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getPartnerDisplayName, getPartnerReference } from "@/lib/partnerBranding";
import { partnerError, partnerFacts } from "@/lib/partnerAdmin";
import { getPartnerLocations, getPartnerUsers, setPartnerStatus } from "@/services/partner-service";
import { PartnerLocations } from "./PartnerLocations";
import { PartnerInvite } from "./PartnerInvite";
import { PartnerLogo } from "./PartnerLogo";
import { PartnerPeople } from "./PartnerPeople";

/** One partner. Locations come first: they decide what the partner's team can see. */
export function PartnerDetail({ partner, credentials, onCredential, onForget, onEdit, onBack, startInvite, onInviteSeen }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("locations"), [asking, setAsking] = useState(false);
  const locations = useQuery({ queryKey: ["partner", partner.id, "locations"], queryFn: () => getPartnerLocations(partner.id) });
  const users = useQuery({ queryKey: ["partner", partner.id, "users"], queryFn: () => getPartnerUsers(partner.id) });
  const active = partner.status === "ACTIVE", count = (locations.data || []).filter(link => link.status === "ACTIVE").length, people = (users.data || []).filter(user => user.active).length;
  const power = useMutation({
    mutationFn: () => setPartnerStatus(partner.id, active ? "INACTIVE" : "ACTIVE"),
    onSuccess: () => { setAsking(false); ["partners", "partner", "admin"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); toast.success(active ? "Partner turned off" : "Partner turned on"); },
  });
  const { filled, missing } = partnerFacts(partner), query = tab === "locations" ? locations : users;

  return <>
    <button type="button" className="kh-link pa-back" onClick={onBack}><ArrowLeftIcon weight="bold" />All partners</button>
    <header className="pa-head"><PartnerLogo partner={partner} /><div><h2>{getPartnerDisplayName(partner)}</h2><p>{getPartnerReference(partner)} {!active && <span className="as-tag as-bad">Turned off</span>}</p></div>
      <button type="button" className="kh-btn" onClick={onEdit}><PencilSimpleIcon weight="bold" />Edit</button><button type="button" className="kh-btn pa-icon" aria-label={active ? "Turn off partner" : "Turn on partner"} aria-expanded={asking} onClick={() => { power.reset(); setAsking(!asking); }}><PowerIcon weight="bold" /></button></header>
    {asking && <div className="pa-ask"><p>{active ? <><b>Turn off {getPartnerDisplayName(partner)}?</b> {count > 0 ? `This also removes its ${count === 1 ? "location" : `${count} locations`}. You'd have to assign ${count === 1 ? "it" : "them"} again.` : "Its team won't be able to use the portal."}</> : <><b>Turn on {getPartnerDisplayName(partner)}?</b> Then assign its locations again.</>}</p>
      {power.isError && <p role="alert" className="kh-error">{partnerError(power.error, "That didn't work. Try again.")}</p>}
      <div className="iv-duo"><button type="button" className="kh-btn" disabled={power.isPending} onClick={() => setAsking(false)}>Cancel</button><button type="button" className={`kh-btn ${active ? "kh-danger" : "kh-go"}`} disabled={power.isPending} onClick={() => power.mutate()}>{power.isPending ? "Saving…" : active ? "Turn off" : "Turn on"}</button></div></div>}
    {active && <PartnerInvite partner={partner} links={locations.data} start={startInvite} onSeen={onInviteSeen} onEdit={onEdit} onGoToLocations={() => setTab("locations")} />}
    <div className="pf-seg pa-tabs" role="group" aria-label="Partner sections">{[["locations", "Locations", locations.isSuccess && count], ["people", "People", users.isSuccess && people], ["details", "Details", false]].map(([key, label, n]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{n !== false && <b>{n}</b>}</button>)}</div>
    {tab === "details" ? <><dl className="pa-facts">{filled.map(([label, value, link]) => <div key={label}><dt>{label}</dt><dd>{link ? <a href={link + value}>{value}</a> : value}</dd></div>)}</dl>
      {missing.length > 0 && <p className="kh-note">Not added yet: {missing.join(", ")}. <button type="button" className="kh-link" onClick={onEdit}>Add now</button></p>}</>
      : query.isPending || (tab === "people" && locations.isPending) ? <p className="kh-note" role="status">Loading…</p>
        : query.isError ? <p className="kh-empty" role="alert"><b>This couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>
          : tab === "locations" ? <PartnerLocations partner={partner} links={locations.data} />
            : <PartnerPeople partner={partner} users={users.data} hasLocation={count > 0} credentials={credentials} onCredential={onCredential} onForget={onForget} onGoToLocations={() => setTab("locations")} />}
  </>;
}
PartnerDetail.propTypes = { partner: PropTypes.object.isRequired, credentials: PropTypes.object.isRequired, onCredential: PropTypes.func.isRequired, onForget: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onBack: PropTypes.func.isRequired, startInvite: PropTypes.bool, onInviteSeen: PropTypes.func };
