import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { PartnerDetail } from "@/components/partner-admin/PartnerDetail";
import { PartnerForm } from "@/components/partner-admin/PartnerForm";
import { PartnerLogo } from "@/components/partner-admin/PartnerLogo";
import { ROLE } from "@/lib/roles";
import { onboardingStage, STAGES } from "@/lib/partnerAdmin";
import { forgetPartnerCredential, getPartnerDisplayName, getPartnerReference, rememberPartnerCredential } from "@/lib/partnerBranding";
import { adminLocationsOptions } from "@/query/options/management";
import { assignPartnerLocation, createPartner, getOnboardingOverview, getPartner, getPartners, updatePartner } from "@/services/partner-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-admin.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/admin/partners")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><PartnersPage /></RoleGuard>,
});

function PartnersPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState(null), [form, setForm] = useState(null); // form: null | { partner? }
  // Kept in memory for this page only; passwords are never written to browser storage.
  const [credentials, setCredentials] = useState({});
  const [search, setSearch] = useState("");
  const partners = useQuery({ queryKey: ["partners"], queryFn: getPartners });
  const selected = useQuery({ queryKey: ["partner", selectedId], queryFn: () => getPartner(selectedId), enabled: Boolean(selectedId) });
  const places = useQuery({ ...adminLocationsOptions({ status: "ACTIVE", size: 100 }), enabled: Boolean(form && !form.partner) });
  const [invitingId, setInvitingId] = useState(null), [stage, setStage] = useState("all");
  const onboarding = useQuery({ queryKey: ["partner-onboarding"], queryFn: getOnboardingOverview });
  const save = useMutation({
    mutationFn: async ({ id, body, logo, place }) => {
      if (id) return updatePartner(id, body, logo);
      const partner = await createPartner(body, logo);
      // The partner exists from here on, so a failed location must not send the admin back to add it twice.
      const placed = place && await assignPartnerLocation(partner.id, { locationId: Number(place.id), relationshipType: place.partnerId == null ? "PRIMARY" : "SECONDARY", effectiveFrom: null, effectiveTo: null }).then(() => true, () => false);
      return { ...partner, placed };
    },
    onSuccess: (partner, { id, place }) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "locations"] });
      if (!id && partner.placed) setInvitingId(partner.id);
      ["partners", "partner"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
      setSelectedId(partner.id); setForm(null);
      if (place && !partner.placed) toast.error(`Partner added, but ${place.name} wasn't assigned. Assign it below.`); else toast.success(id ? "Partner saved" : "Partner added");
    },
  });
  const openForm = partner => { save.reset(); setForm({ partner }); };
  const rows = (partners.data || []).filter(partner => `${getPartnerDisplayName(partner)} ${getPartnerReference(partner)} ${partner.primaryContactName || ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const stageOf = Object.fromEntries((onboarding.data || []).map(row => [row.partnerId, onboardingStage(row)])), late = Object.fromEntries((onboarding.data || []).map(row => [row.partnerId, row.status !== "COMPLETED" && row.expired]));
  const counts = rows.reduce((all, { id }) => ({ ...all, [stageOf[id] || "none"]: (all[stageOf[id] || "none"] || 0) + 1 }), {}), shown = rows.filter(({ id }) => stage === "all" || (stageOf[id] || "none") === stage);

  return <main className="kh kh-page mx mx-page pa">
    {selectedId ? selected.data
      ? <PartnerDetail key={selectedId} startInvite={invitingId === selectedId} onInviteSeen={() => setInvitingId(null)} partner={selected.data} credentials={credentials[selectedId] || {}} onCredential={data => setCredentials(old => rememberPartnerCredential(old, selectedId, data))} onForget={phone => setCredentials(old => forgetPartnerCredential(old, selectedId, phone))} onEdit={() => openForm(selected.data)} onBack={() => setSelectedId(null)} />
      : <p className="kh-empty" role={selected.isError ? "alert" : "status"}>{selected.isError ? <><b>This partner couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => selected.refetch()}>Try again</button><br /><button type="button" className="kh-link" onClick={() => setSelectedId(null)}>All partners</button></> : "Loading…"}</p>
      : <>
        <div className="kh-dock pa-dock"><button type="button" className="kh-scan" onClick={() => openForm()}><PlusIcon weight="bold" />Add partner</button></div>
        {(partners.data || []).length > 6 && <input type="search" className="pa-find" aria-label="Search partners" placeholder="Partner, code or contact" value={search} onChange={e => setSearch(e.target.value)} />}
        {onboarding.data?.length > 0 && <div className="pa-stages" role="group" aria-label="Filter by onboarding">{[["all", "All", rows.length], ...Object.entries(STAGES).map(([key, label]) => [key, label, counts[key] || 0]), ...(counts.none || stage === "none" ? [["none", "Not invited", counts.none || 0]] : [])].map(([key, label, n]) => <button key={key} type="button" data-stage={key} aria-pressed={stage === key} onClick={() => setStage(key)}>{label} {n}</button>)}</div>}
        {partners.isPending && <p className="kh-empty" role="status">Loading…</p>}
        {partners.isError && <p className="kh-empty" role="alert"><b>Partners couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => partners.refetch()}>Try again</button></p>}
        {partners.isSuccess && !shown.length && <p className="kh-empty">{stage !== "all" ? <>No partner is here now. <button type="button" className="kh-link" onClick={() => setStage("all")}>Show all</button></> : search ? "No partner matches that." : <><b>No partners yet</b>Add the companies that run the buildings you serve.</>}</p>}
        {shown.length > 0 && <ul className="as-cards">{shown.map(partner => <li key={partner.id}><button type="button" className="kh-row as-wrap" onClick={() => setSelectedId(partner.id)}><PartnerLogo partner={partner} /><span className="kh-main"><span className="kh-name">{getPartnerDisplayName(partner)}</span><span className="kh-sub">{getPartnerReference(partner)}{partner.locationCount > 0 && `, ${partner.locationCount} ${partner.locationCount === 1 ? "location" : "locations"}`}</span></span>{partner.status !== "ACTIVE" ? <span className="as-tag">Off</span> : !partner.locationCount ? <span className="as-tag as-warn">Needs a location</span> : late[partner.id] ? <span className="as-tag as-warn">Link expired</span> : stageOf[partner.id] && <span className="pa-stage" data-stage={stageOf[partner.id]}>{STAGES[stageOf[partner.id]]}</span>}<CaretRightIcon weight="bold" /></button></li>)}</ul>}
      </>}
    {form && <PartnerForm partner={form.partner} locations={places.data} saving={save.isPending} error={save.error} onSave={(body, logo, place) => save.mutate({ id: form.partner?.id, body, logo, place })} onClose={() => setForm(null)} />}
  </main>;
}
