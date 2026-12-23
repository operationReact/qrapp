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
import { forgetPartnerCredential, getPartnerDisplayName, getPartnerReference, rememberPartnerCredential } from "@/lib/partnerBranding";
import { createPartner, getPartner, getPartners, updatePartner } from "@/services/partner-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-admin.css";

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
  const save = useMutation({
    mutationFn: ({ id, body, logo }) => id ? updatePartner(id, body, logo) : createPartner(body, logo),
    onSuccess: (partner, { id }) => {
      ["partners", "partner"].forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
      setSelectedId(partner.id); setForm(null);
      toast.success(id ? "Partner saved" : "Partner added. Now assign a location.");
    },
  });
  const openForm = partner => { save.reset(); setForm({ partner }); };
  const rows = (partners.data || []).filter(partner => `${getPartnerDisplayName(partner)} ${getPartnerReference(partner)} ${partner.primaryContactName || ""}`.toLowerCase().includes(search.trim().toLowerCase()));

  return <main className="kh kh-page mx mx-page pa">
    {selectedId ? selected.data
      ? <PartnerDetail key={selectedId} partner={selected.data} credentials={credentials[selectedId] || {}} onCredential={data => setCredentials(old => rememberPartnerCredential(old, selectedId, data))} onForget={phone => setCredentials(old => forgetPartnerCredential(old, selectedId, phone))} onEdit={() => openForm(selected.data)} onBack={() => setSelectedId(null)} />
      : <p className="kh-empty" role={selected.isError ? "alert" : "status"}>{selected.isError ? <><b>This partner couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => selected.refetch()}>Try again</button><br /><button type="button" className="kh-link" onClick={() => setSelectedId(null)}>All partners</button></> : "Loading…"}</p>
      : <>
        <div className="kh-dock pa-dock"><button type="button" className="kh-scan" onClick={() => openForm()}><PlusIcon weight="bold" />Add partner</button></div>
        {(partners.data || []).length > 6 && <input type="search" className="pa-find" aria-label="Search partners" placeholder="Partner, code or contact" value={search} onChange={e => setSearch(e.target.value)} />}
        {partners.isPending && <p className="kh-empty" role="status">Loading…</p>}
        {partners.isError && <p className="kh-empty" role="alert"><b>Partners couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => partners.refetch()}>Try again</button></p>}
        {partners.isSuccess && !rows.length && <p className="kh-empty">{search ? "No partner matches that." : <><b>No partners yet</b>Add the companies that run the buildings you serve.</>}</p>}
        {rows.length > 0 && <ul className="as-cards">{rows.map(partner => <li key={partner.id}><button type="button" className="kh-row as-wrap" onClick={() => setSelectedId(partner.id)}><PartnerLogo partner={partner} /><span className="kh-main"><span className="kh-name">{getPartnerDisplayName(partner)}</span><span className="kh-sub">{getPartnerReference(partner)}{partner.locationCount > 0 && `, ${partner.locationCount} ${partner.locationCount === 1 ? "location" : "locations"}`}</span></span>{partner.status !== "ACTIVE" ? <span className="as-tag">Off</span> : !partner.locationCount && <span className="as-tag as-warn">Needs a location</span>}<CaretRightIcon weight="bold" /></button></li>)}</ul>}
      </>}
    {form && <PartnerForm partner={form.partner} saving={save.isPending} error={save.error} onSave={(body, logo) => save.mutate({ id: form.partner?.id, body, logo })} onClose={() => setForm(null)} />}
  </main>;
}
