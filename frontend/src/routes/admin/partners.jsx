import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeIcon, EyeSlashIcon, ListIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { PartnerDetail } from "@/components/partner-admin/PartnerDetail";
import { PartnerForm } from "@/components/partner-admin/PartnerForm";
import { PartnerLogo } from "@/components/partner-admin/PartnerLogo";
import { Building } from "@/components/partner-onboarding/Building";
import { useSidebar } from "@/components/ui/sidebar";
import { ROLE } from "@/lib/roles";
import { nextStep, STAGES } from "@/lib/partnerAdmin";
import { forgetPartnerCredential, getPartnerDisplayName, getPartnerReference, rememberPartnerCredential } from "@/lib/partnerBranding";
import { adminLocationsOptions } from "@/query/options/management";
import { assignPartnerLocation, createPartner, getOnboardingOverview, getPartner, getPartners, updatePartner } from "@/services/partner-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-onboarding.css";
import "@/styles/partner-admin.css";
import "@/styles/signature-pad.css";

export const Route = createFileRoute("/admin/partners")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><PartnersPage /></RoleGuard>,
});

const SHOW_OFF = "partners-show-off";
const readShowOff = () => { try { return localStorage.getItem(SHOW_OFF) === "1"; } catch { return false; } };

function PartnersPage() {
  const queryClient = useQueryClient(), { toggleSidebar } = useSidebar();
  const [selectedId, setSelectedId] = useState(null), [form, setForm] = useState(null); // form: null | { partner? }
  // Kept in memory for this page only; passwords are never written to browser storage.
  const [credentials, setCredentials] = useState({});
  const [search, setSearch] = useState("");
  const partners = useQuery({ queryKey: ["partners"], queryFn: getPartners });
  const selected = useQuery({ queryKey: ["partner", selectedId], queryFn: () => getPartner(selectedId), enabled: Boolean(selectedId) });
  const places = useQuery({ ...adminLocationsOptions({ status: "ACTIVE", size: 100 }), enabled: Boolean(form && !form.partner) });
  const [invitingId, setInvitingId] = useState(null), [stage, setStage] = useState("all"), [showOff, setShowOff] = useState(readShowOff);
  const toggleOff = () => { setShowOff(!showOff); try { localStorage.setItem(SHOW_OFF, showOff ? "0" : "1"); } catch { /* Only remembered where the browser allows it. */ } };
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
  const formSheet = form && <PartnerForm partner={form.partner} locations={places.data} saving={save.isPending} error={save.error} onSave={(body, logo, place) => save.mutate({ id: form.partner?.id, body, logo, place })} onClose={() => setForm(null)} />;
  const rowOf = Object.fromEntries((onboarding.data || []).map(row => [row.partnerId, row]));
  const cards = rows.map(partner => ({ partner, next: nextStep(partner, rowOf[partner.id]) }));
  const counts = cards.reduce((all, { next }) => ({ ...all, [next.stage]: (all[next.stage] || 0) + 1 }), {});
  // Turned-off partners stay out of the list unless asked for. A search still finds them, and so does the Off box.
  const listed = showOff || search.trim() ? cards : cards.filter(({ next }) => next.stage !== "off");
  // Whatever waits for us comes first, and turned-off partners last.
  const order = ({ next }) => next.ours ? 0 : next.stage === "off" ? 2 : 1;
  const shown = (stage === "all" ? listed : cards.filter(({ next }) => next.stage === stage)).sort((a, b) => order(a) - order(b)), waiting = cards.filter(({ next }) => next.ours).length;

  if (selectedId && selected.data) return <main className="kh mx pa pa-screen">
    <PartnerDetail key={selectedId} startInvite={invitingId === selectedId} onInviteSeen={() => setInvitingId(null)} partner={selected.data} credentials={credentials[selectedId] || {}} onCredential={data => setCredentials(old => rememberPartnerCredential(old, selectedId, data))} onForget={phone => setCredentials(old => forgetPartnerCredential(old, selectedId, phone))} onEdit={() => openForm(selected.data)} onBack={() => setSelectedId(null)} />
    {formSheet}
  </main>;

  return <main className="kh mx pa pa-screen">
    <section className="ptn-hero is-list">
      <div className="pa-bar"><button type="button" className="pa-glass pa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><h1>Corporate partners</h1><p>{partners.isSuccess && onboarding.isSuccess ? !cards.length ? "The companies whose buildings you serve" : waiting ? `${waiting} ${waiting === 1 ? "needs" : "need"} you today` : "Nothing is waiting for you" : "\u00a0"}</p>
        <button type="button" className="pa-gold" onClick={() => openForm()}><PlusIcon weight="bold" />Add partner</button></div>
      <Building stage={5} />
    </section>
    <section className="pa-body">
      {selectedId ? <p className="kh-empty" role={selected.isError ? "alert" : "status"}>{selected.isError ? <><b>This partner couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => selected.refetch()}>Try again</button><br /><button type="button" className="kh-link" onClick={() => setSelectedId(null)}>All partners</button></> : "Loading…"}</p> : <>
        {(partners.data || []).length > 0 && <div className="pa-stages" role="group" aria-label="Filter by stage">{[["all", "All"], ["new", "New"], ...Object.entries(STAGES), ["off", "Off"]].map(([key, label]) => { const n = key === "all" ? listed.length : counts[key] || 0; return <button key={key} type="button" data-stage={key} aria-label={`${label} ${n}`} aria-pressed={stage === key} disabled={!n && stage !== key} onClick={() => setStage(key)}><b>{n}</b>{label}</button>; })}</div>}
        {(partners.data || []).length > 6 && <input type="search" className="pa-find" aria-label="Search partners" placeholder="Partner, code or contact" value={search} onChange={e => setSearch(e.target.value)} />}
        {partners.isPending && <p className="kh-empty" role="status">Loading…</p>}
        {partners.isError && <p className="kh-empty" role="alert"><b>Partners couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => partners.refetch()}>Try again</button></p>}
        {onboarding.isError && partners.isSuccess && <p className="kh-error" role="alert">Stages couldn&apos;t be loaded, so these may look new. <button type="button" className="kh-link" onClick={() => onboarding.refetch()}>Try again</button></p>}
        {partners.isSuccess && !shown.length && <p className="kh-empty">{stage !== "all" ? <>No partner is here now. <button type="button" className="kh-link" onClick={() => setStage("all")}>Show all</button></> : search ? "No partner matches that." : cards.length ? "Every partner is turned off." : <><b>No partners yet</b>Add the first one, then invite them by email.</>}</p>}
        {shown.length > 0 && <ul className="pa-cards">{shown.map(({ partner, next }) => <li key={partner.id}><button type="button" data-stage={next.stage} className={next.ours ? "is-ours" : ""} onClick={() => setSelectedId(partner.id)}>
          <PartnerLogo partner={partner} /><span className="pa-card-main"><b>{getPartnerDisplayName(partner)}</b><span>{next.text}</span></span><span className="pa-stage">{{ new: "New", off: "Off", ...STAGES }[next.stage]}</span>
          <span className="pa-line" aria-hidden="true">{Object.keys(STAGES).map((key, n) => <i key={key} data-stage={key} className={n <= Object.keys(STAGES).indexOf(next.stage) ? "on" : ""} />)}</span></button></li>)}</ul>}
        {stage === "all" && !search.trim() && counts.off > 0 && <button type="button" className="ptn-off-toggle" aria-pressed={showOff} onClick={toggleOff}>{showOff ? <EyeSlashIcon weight="bold" /> : <EyeIcon weight="bold" />}{showOff ? "Hide turned off" : `Show ${counts.off} turned off`}</button>}
      </>}
    </section>
    {formSheet}
  </main>;
}
