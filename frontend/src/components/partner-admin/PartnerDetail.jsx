import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, PencilSimpleIcon, PhoneIcon, PowerIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getPartnerDisplayName, getPartnerReference, normalizePartnerPhone } from "@/lib/partnerBranding";
import { onboardingStage, partnerError, partnerFacts, SCENES, STAGES } from "@/lib/partnerAdmin";
import { joined } from "@/lib/partnerOnboarding";
import { PartnerScene } from "@/components/partner-onboarding/PartnerScene";
import { usePartnerArt } from "./usePartnerArt";
import { getPartnerLocations, getPartnerOnboarding, getPartnerUsers, setPartnerStatus } from "@/services/partner-service";
import { PartnerLocations } from "./PartnerLocations";
import { PartnerInvite } from "./PartnerInvite";
import { PartnerLogo } from "./PartnerLogo";
import { PartnerPeople } from "./PartnerPeople";

/** One partner. Locations come first: they decide what the partner's team can see. */
export function PartnerDetail({ partner, credentials, onCredential, onForget, onEdit, onBack, startInvite, onInviteSeen }) {
  const queryClient = useQueryClient();
  const art = usePartnerArt(partner), [tab, setTab] = useState("locations"), [asking, setAsking] = useState(false);
  const locations = useQuery({ queryKey: ["partner", partner.id, "locations"], queryFn: () => getPartnerLocations(partner.id) });
  const users = useQuery({ queryKey: ["partner", partner.id, "users"], queryFn: () => getPartnerUsers(partner.id) });
  const active = partner.status === "ACTIVE", count = (locations.data || []).filter(link => link.status === "ACTIVE").length, people = (users.data || []).filter(user => user.active).length;
  const power = useMutation({
    mutationFn: () => setPartnerStatus(partner.id, active ? "INACTIVE" : "ACTIVE"),
    onSuccess: () => { setAsking(false); ["partners", "partner", "admin"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] })); toast.success(active ? "Partner turned off" : "Partner turned on"); },
  });
  const onboarding = useQuery({ queryKey: ["partner", partner.id, "onboarding"], queryFn: () => getPartnerOnboarding(partner.id), enabled: active }), stage = onboardingStage(onboarding.data?.invitation);
  const paid = Boolean(onboarding.data?.commission || onboarding.data?.invitation?.ratePercent != null), { filled, missing } = partnerFacts(partner, paid), query = tab === "locations" ? locations : users;

  const phone = normalizePartnerPhone(partner.primaryContactPhone), places = (locations.data || []).filter(link => link.status === "ACTIVE").map(link => link.locationName), name = getPartnerDisplayName(partner);

  return <>
    <section className="ptn-hero" data-stage={stage || "new"}>
      <div className="pa-bar"><button type="button" className="pa-glass" aria-label="All partners" onClick={onBack}><ArrowLeftIcon weight="bold" /></button><span />
        <button type="button" className="pa-glass is-wide" onClick={onEdit}><PencilSimpleIcon weight="bold" />Edit</button><button type="button" className="pa-glass" aria-label={active ? "Turn off partner" : "Turn on partner"} aria-expanded={asking} onClick={() => { power.reset(); setAsking(!asking); }}><PowerIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><span className="pa-stage">{!active ? "Turned off" : onboarding.data?.invitation?.suggestionsAt ? "Suggested changes" : stage ? STAGES[stage] : "New"}</span><h1>{name}</h1><p>{places.length ? joined(places) : locations.isSuccess ? "No location yet" : "\u00a0"}</p></div>
      <PartnerScene scene={active ? SCENES[stage || "new"] : "plan"} theme={art.theme} />
    </section>
    <section className="pa-body">
    <div className="pa-who"><PartnerLogo partner={partner} /><div><b>{partner.primaryContactName || "No contact yet"}</b><span>{partner.primaryContactEmail}</span></div>
      {phone && <a className="pa-round" href={`tel:${phone}`} aria-label={`Call ${partner.primaryContactName}`}><PhoneIcon weight="fill" /></a>}{phone && <a className="pa-round is-chat" href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${partner.primaryContactName}`}><WhatsappLogoIcon weight="fill" /></a>}</div>
    {asking && <div className="pa-ask"><p>{active ? <><b>Turn off {name}?</b> {count > 0 ? `This also removes its ${count === 1 ? "location" : `${count} locations`}. You'd have to assign ${count === 1 ? "it" : "them"} again.` : "Its team won't be able to use the portal."}</> : <><b>Turn on {name}?</b> Then assign its locations again.</>}</p>
      {power.isError && <p role="alert" className="kh-error">{partnerError(power.error, "That didn't work. Try again.")}</p>}
      <div className="iv-duo"><button type="button" className="kh-btn" disabled={power.isPending} onClick={() => setAsking(false)}>Cancel</button><button type="button" className={`kh-btn ${active ? "kh-danger" : "kh-go"}`} disabled={power.isPending} onClick={() => power.mutate()}>{power.isPending ? "Saving…" : active ? "Turn off" : "Turn on"}</button></div></div>}
    {active && <PartnerInvite partner={partner} art={art} links={locations.data} start={startInvite} onSeen={onInviteSeen} onEdit={onEdit} onGoToLocations={() => setTab("locations")} />}
    <div className="pf-seg ptn-tabs" role="group" aria-label="Partner sections">{[["locations", "Locations", locations.isSuccess && count], ["people", "People", users.isSuccess && people], ["details", "Details", false]].map(([key, label, n]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{n !== false && <b>{n}</b>}</button>)}</div>
    {tab === "details" ? <><dl className="pa-facts"><div><dt>Partner ID</dt><dd>{getPartnerReference(partner)}</dd></div>{filled.map(([label, value, link]) => <div key={label}><dt>{label}</dt><dd>{link ? <a href={link + value}>{value}</a> : value}</dd></div>)}</dl>
      {missing.length > 0 && <p className="kh-note">Not added yet: {missing.join(", ")}. <button type="button" className="kh-link" onClick={onEdit}>Add now</button></p>}</>
      : query.isPending || (tab === "people" && locations.isPending) ? <p className="kh-note" role="status">Loading…</p>
        : query.isError ? <p className="kh-empty" role="alert"><b>This couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>
          : tab === "locations" ? <PartnerLocations partner={partner} links={locations.data} />
            : <PartnerPeople partner={partner} users={users.data} hasLocation={count > 0} credentials={credentials} onCredential={onCredential} onForget={onForget} onGoToLocations={() => setTab("locations")} />}
    </section>
  </>;
}
PartnerDetail.propTypes = { partner: PropTypes.object.isRequired, credentials: PropTypes.object.isRequired, onCredential: PropTypes.func.isRequired, onForget: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired, onBack: PropTypes.func.isRequired, startInvite: PropTypes.bool, onInviteSeen: PropTypes.func };
