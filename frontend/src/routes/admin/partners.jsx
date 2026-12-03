import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, CreditCard, Loader2, MapPin, Plus, Search, ShieldCheck, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import "@/styles/control-center-compact.css";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { adminLocationsOptions, adminUsersOptions } from "@/query/options/management";
import {
  assignPartnerLocation, createPartner, getPartner, getPartnerLocations, getPartnerUsers,
  getPartners, addPartnerUser, createPartnerUser, invitePartnerUser, removePartnerLocation, setPartnerStatus,
  updatePartner, updatePartnerUser,
} from "@/services/partner-service";

export const Route = createFileRoute("/admin/partners")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><PartnersPage /></RoleGuard>,
});

const emptyForm = {
  partnerCode: "", legalName: "", displayName: "", primaryContactName: "",
  primaryContactEmail: "", primaryContactPhone: "", alternateContactPhone: "",
  businessType: "", registeredAddress: "", city: "", state: "", pincode: "",
  gstRegistered: false, gstin: "", pan: "", tan: "", fssai: "",
  accountHolderName: "", bankName: "", accountNumber: "", ifsc: "", upiId: "", logoUrl: "",
};

function apiErrorMessage(error, fallback) {
  const data = error?.response?.data;
  if (typeof data === "string" && data.trim()) return data;
  if (typeof data?.message === "string" && data.message.trim()) return data.message;
  return error?.message || fallback;
}

function PartnersPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const partnersQuery = useQuery({ queryKey: ["partners"], queryFn: getPartners });
  const selected = useQuery({ queryKey: ["partner", selectedId], queryFn: () => getPartner(selectedId), enabled: Boolean(selectedId) });
  const locations = useQuery({ queryKey: ["partner", selectedId, "locations"], queryFn: () => getPartnerLocations(selectedId), enabled: Boolean(selectedId) });
  const users = useQuery({ queryKey: ["partner", selectedId, "users"], queryFn: () => getPartnerUsers(selectedId), enabled: Boolean(selectedId) });
  const filtered = (partnersQuery.data || []).filter((partner) =>
    (!statusFilter || partner.status === statusFilter)
    && `${partner.displayName} ${partner.partnerCode} ${partner.primaryContactName}`.toLowerCase().includes(query.toLowerCase()));
  const save = useMutation({
    mutationFn: ({ id, payload, logo }) => id ? updatePartner(id, payload, logo) : createPartner(payload, logo),
    onSuccess: (partner) => {
      queryClient.invalidateQueries({ queryKey: ["partners"] });
      queryClient.invalidateQueries({ queryKey: ["partner", partner.id] });
      setSelectedId(partner.id); setFormOpen(false); setEditing(null);
      toast.success(editing ? "Partner updated." : "Partner created.");
    },
    onError: (error) => toast.error(error?.response?.status === 409 ? "Partner code is already in use." : apiErrorMessage(error, "Unable to save partner.")),
  });
  const status = useMutation({
    mutationFn: ({ id, value }) => setPartnerStatus(id, value),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["partners"] }); queryClient.invalidateQueries({ queryKey: ["partner", selectedId] }); toast.success("Partner status updated."); },
    onError: () => toast.error("Unable to update partner status."),
  });
  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = () => { setEditing(selected.data); setFormOpen(true); };
  return <main className={`partner-admin-page admin-control-center mx-auto min-h-screen w-full max-w-[1440px] space-y-5 bg-[var(--cc-page)] p-4 pb-10 text-[var(--cc-text)] md:p-6 ${selectedId ? "partner-selected" : ""}`}>
    <div className="bb-partner-directory-heading"><div><h1>Partners</h1><p>{partnersQuery.isLoading ? "Loading partners…" : partnersQuery.isError ? "Directory unavailable" : `${(partnersQuery.data || []).length} business partners`}</p></div><Button onClick={openCreate} className="cc-primary-action"><Plus size={16} /> Add Partner</Button></div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(17rem,.8fr)_minmax(0,1.7fr)]">
      <Card className={`bb-partner-directory rounded-[16px] border-[var(--cc-border)] bg-white ${selectedId ? "hidden lg:block" : ""}`}><CardContent className="bb-partner-directory-content"><div className="bb-partner-search relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--cc-muted-text)]" /><Input className="h-11 pl-9" aria-label="Search partner or code" placeholder="Search partner or code" value={query} onChange={(event) => setQuery(event.target.value)} /></div><select aria-label="Filter partners by status" className="bb-partner-status-filter h-10 w-full rounded-lg border px-2 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select>{partnersQuery.isLoading ? <Loading /> : partnersQuery.isError ? <p role="alert" className="bb-partner-empty">Unable to load partners. <button type="button" onClick={() => partnersQuery.refetch()}>Retry</button></p> : filtered.length ? <div className="space-y-2">{filtered.map((partner) => <button type="button" key={partner.id} onClick={() => setSelectedId(partner.id)} className={`w-full rounded-[14px] border p-3 text-left ${selectedId === partner.id ? "border-[var(--cc-primary)] bg-[var(--cc-primary-light)]" : "border-[var(--cc-border)] hover:bg-[var(--cc-page)]"}`}><div className="flex items-center justify-between gap-2"><span className="truncate font-semibold">{partner.displayName}</span><Badge variant={partner.status === "ACTIVE" ? "default" : "secondary"}>{partner.status}</Badge></div><p className="mt-1 text-xs text-[var(--cc-secondary-text)]">{partner.partnerCode} · {partner.locationCount} locations</p></button>)}</div> : <div className="bb-partner-empty"><Building2 size={24} aria-hidden="true" /><strong>{query || statusFilter ? "No matching partners" : "No partners yet"}</strong><p>{query || statusFilter ? "Try another search or status." : "Add a business partner to get started."}</p></div>}</CardContent></Card>
      {selected.data ? <PremiumPartnerDetail partner={selected.data} locations={locations.data || []} users={users.data || []} locationsLoading={locations.isLoading} onBack={() => setSelectedId(null)} onEdit={openEdit} onToggle={() => status.mutate({ id: selected.data.id, value: selected.data.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" })} /> : <Card className="hidden min-h-80 place-items-center rounded-[16px] border-[var(--cc-border)] bg-white lg:grid"><p className="text-sm text-[var(--cc-muted-text)]">Select a partner to view details.</p></Card>}
    </div>
    {formOpen && <PartnerForm initial={editing} pending={save.isPending} onClose={() => setFormOpen(false)} onSubmit={(payload, logo) => save.mutate({ id: editing?.id, payload, logo })} />}
  </main>;
}

function PremiumPartnerDetail({ partner, locations, users, locationsLoading, onBack, onEdit, onToggle }) {
  const queryClient = useQueryClient();
  const available = useQuery({ ...adminLocationsOptions({ status: "ACTIVE" }), enabled: Boolean(partner.id) });
  const [tab, setTab] = useState("overview");
  const [locationId, setLocationId] = useState("");
  const [relationshipType, setRelationshipType] = useState("PRIMARY");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userStatus, setUserStatus] = useState("");
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [credentialResult, setCredentialResult] = useState(null);
  const [newUser, setNewUser] = useState({ name: "", phone: "", role: "PARTNER_USER" });
  const assign = useMutation({ mutationFn: () => assignPartnerLocation(partner.id, { locationId: Number(locationId), relationshipType, effectiveFrom: effectiveFrom || null, effectiveTo: effectiveTo || null }), onSuccess: () => { setLocationId(""); setEffectiveFrom(""); setEffectiveTo(""); queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "locations"] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); toast.success("Location assigned."); }, onError: (error) => toast.error(apiErrorMessage(error, "Unable to assign location.")) });
  const remove = useMutation({ mutationFn: (id) => removePartnerLocation(partner.id, id), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "locations"] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); toast.success("Location assignment deactivated."); }, onError: () => toast.error("Unable to remove assignment.") });
  const toggleUser = useMutation({ mutationFn: ({ id, active }) => updatePartnerUser(partner.id, id, { active }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }), onError: () => toast.error("Unable to update user association.") });
  const inviteUser = useMutation({ mutationFn: (id) => invitePartnerUser(partner.id, id), onSuccess: (data) => setCredentialResult({ ...data, issuedAt: new Date(), reset: true }), onError: (error) => toast.error(apiErrorMessage(error, "Unable to reset credentials.")) });
  const createUser = useMutation({ mutationFn: () => createPartnerUser(partner.id, newUser), onSuccess: (data) => { queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }); setCreateUserOpen(false); setNewUser({ name: "", phone: "", role: "PARTNER_USER" }); setCredentialResult({ ...data, issuedAt: new Date() }); }, onError: (error) => toast.error(apiErrorMessage(error, "Unable to create user.")) });
  const filteredUsers = users.filter((user) => `${user.name || ""} ${user.phone || ""}`.toLowerCase().includes(userSearch.toLowerCase()) && (!userStatus || (userStatus === "ACTIVE" ? user.active : !user.active)));
  const activeLocations = locations.filter((location) => location.status === "ACTIVE");
  const activeUsers = users.filter((user) => user.active);
  const details = [
    ["Contact", partner.primaryContactName],
    ["Email", partner.primaryContactEmail],
    ["Phone", partner.primaryContactPhone],
    ["Business", partner.businessType || "Not specified"],
    ["Address", [partner.registeredAddress, partner.city, partner.state, partner.pincode].filter(Boolean).join(", ") || "Not specified"],
    ["GST / PAN", `${partner.gstin || "GST not provided"} · ${partner.pan || "PAN not provided"}`],
  ];
  return <Card className="partner-detail-card overflow-hidden rounded-[24px] border-0 bg-white shadow-[0_18px_60px_rgba(51,38,65,.10)]"><div className="partner-detail-hero relative overflow-hidden px-5 py-6 text-white md:px-7"><Button className="relative z-10 mb-5 px-0 text-white/70 hover:bg-transparent hover:text-white lg:hidden" variant="ghost" onClick={onBack}>← All partners</Button><div className="relative z-10 flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><div className="partner-brand-lockup grid size-14 shrink-0 place-items-center rounded-2xl bg-white p-1 shadow-[0_10px_24px_rgba(0,0,0,.18)]">{partner.logoUrl ? <img src={partner.logoUrl} alt="" className="size-full rounded-xl object-contain" /> : <Building2 className="size-7 text-[#302238]" />}</div><div className="min-w-0"><p className="truncate text-xl font-bold">{partner.displayName}</p><p className="truncate text-sm text-white/70">{partner.legalName} · {partner.partnerCode}</p></div></div><div className="partner-action-row flex gap-2"><Button variant="secondary" className="rounded-xl bg-white/15 text-white hover:bg-white/25" onClick={onEdit}>Edit</Button><Button variant="secondary" className="rounded-xl bg-white text-[#302238] hover:bg-white/90" onClick={onToggle}>{partner.status === "ACTIVE" ? "Deactivate" : "Activate"}</Button></div></div><div className="mt-6 flex items-center gap-2 text-sm text-white/80"><ShieldCheck className="size-4" /> Partner account <span className="rounded-full bg-emerald-400/20 px-2.5 py-1 text-xs font-semibold text-emerald-100">{partner.status}</span></div>  </div><div className="partner-kpi-strip grid grid-cols-3 gap-px border-b bg-[var(--cc-border)]"><Metric icon={MapPin} label="Locations" value={activeLocations.length} /><Metric icon={Users} label="Active users" value={activeUsers.length} /><Metric icon={CreditCard} label="Compliance" value={partner.gstin ? "GSTIN" : "Pending"} /></div><div className="partner-detail-tabs flex gap-1 overflow-x-auto border-b bg-white px-4 py-3 md:px-7"><Tab active={tab === "overview"} onClick={() => setTab("overview")}>Overview</Tab><Tab active={tab === "locations"} onClick={() => setTab("locations")}>Locations <span>{activeLocations.length}</span></Tab><Tab active={tab === "users"} onClick={() => setTab("users")}>Users <span>{users.length}</span></Tab></div>      <CardContent className="partner-detail-content p-4 md:p-7">{tab === "overview" && <div className="partner-overview-grid grid gap-3 md:grid-cols-2">{details.map(([label, value]) => <Info key={label} label={label} value={value} />)}</div>  }{tab === "locations" && <section className="partner-location-section space-y-4"><div><h2 className="font-semibold">Location assignments</h2><p className="text-sm text-muted-foreground">Manage active and historical partner relationships.</p></div><div className="grid gap-2 md:grid-cols-[1fr_auto_auto_auto]"><select className="h-11 min-w-0 rounded-xl border px-3 text-sm" value={locationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Assign active location</option>{(available.data || []).filter((item) => !locations.some((link) => link.locationId === item.id && link.status === "ACTIVE")).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select className="h-11 rounded-xl border px-3 text-sm" value={relationshipType} onChange={(event) => setRelationshipType(event.target.value)}><option value="PRIMARY">Primary</option><option value="SECONDARY">Secondary</option></select><Input type="date" aria-label="Effective from" className="h-11 rounded-xl" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /><Button className="h-11 rounded-xl" disabled={!locationId || assign.isPending} onClick={() => assign.mutate()}>Assign</Button></div>{effectiveFrom && <Input type="date" aria-label="Effective to" className="h-11 rounded-xl" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} />}{locationsLoading ? <Loading /> : activeLocations.length ? <div className="grid gap-3 sm:grid-cols-2">{activeLocations.map((link) => <div key={link.id} className="rounded-2xl border bg-[var(--cc-page)] p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{link.locationName}</p><p className="mt-1 text-xs text-muted-foreground">{link.relationshipType} · Active</p></div><MapPin className="size-4 text-[var(--cc-primary)]" /></div><Button variant="outline" size="sm" className="mt-4 rounded-lg" onClick={() => remove.mutate(link.id)}>Deactivate</Button></div>)}</div> : <Empty text="No locations assigned." />}</section>}{tab === "users" && <section className="space-y-4">  <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">Partner users</h2><p className="text-sm text-muted-foreground">Create access with temporary credentials.</p></div><Button className="shrink-0 rounded-xl" onClick={() => setCreateUserOpen(true)}>New user</Button></div>{credentialResult && <CredentialPanel data={credentialResult} onDismiss={() => setCredentialResult(null)} />}{createUserOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1e1725]/55 p-3 sm:items-center sm:p-6"><div className="w-full max-w-md rounded-[24px] bg-white p-5 shadow-2xl"><div className="mb-5 flex items-start justify-between gap-4"><div><h3 className="text-lg font-bold">Create Partner user</h3><p className="mt-1 text-sm text-muted-foreground">A temporary password will be generated.</p></div><Button type="button" size="icon" variant="ghost" className="shrink-0 rounded-xl" onClick={() => setCreateUserOpen(false)}><X className="size-4" /></Button></div><div className="space-y-3"><Field label="Full name" required value={newUser.name} onChange={(event) => setNewUser({ ...newUser, name: event.target.value })} /><Field label="Phone number" required value={newUser.phone} onChange={(event) => setNewUser({ ...newUser, phone: event.target.value })} />  <div className="space-y-2"><span className="text-xs font-semibold">Partner role</span><div className="grid grid-cols-2 gap-2"><button type="button" className={`rounded-xl border px-3 py-3 text-left text-sm ${newUser.role === "PARTNER_USER" ? "border-[var(--cc-primary)] bg-[var(--cc-primary-light)] text-[var(--cc-primary)]" : "bg-white"}`} onClick={() => setNewUser({ ...newUser, role: "PARTNER_USER" })}><span className="block font-semibold">Partner user</span><span className="mt-1 block text-xs text-muted-foreground">View access</span></button><button type="button" className={`rounded-xl border px-3 py-3 text-left text-sm ${newUser.role === "PARTNER_ADMIN" ? "border-[var(--cc-primary)] bg-[var(--cc-primary-light)] text-[var(--cc-primary)]" : "bg-white"}`} onClick={() => setNewUser({ ...newUser, role: "PARTNER_ADMIN" })}><span className="block font-semibold">Partner admin</span><span className="mt-1 block text-xs text-muted-foreground">Manage access</span></button></div></div></div><div className="mt-6 grid grid-cols-2 gap-2"><Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setCreateUserOpen(false)}>Cancel</Button><Button className="h-11 rounded-xl" disabled={!newUser.name || !newUser.phone || createUser.isPending} onClick={() => createUser.mutate()}>{createUser.isPending ? "Creating..." : "Create user"}</Button></div></div></div>}<div className="grid gap-2 md:grid-cols-[1fr_auto]"><Input className="h-11 rounded-xl" placeholder="Search name or phone" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} />  <UserStatusFilter value={userStatus} onChange={setUserStatus} /></div>{filteredUsers.length ? <div className="grid gap-3">{filteredUsers.map((user) =>   <div key={user.id} className="partner-user-card flex flex-wrap items-center gap-3 rounded-2xl border bg-[var(--cc-page)] p-4"><div className="grid size-10 place-items-center rounded-xl bg-white text-[var(--cc-primary)]"><Users className="size-4" /></div><div className="min-w-0 flex-1"><p className="truncate font-semibold">{user.name || "Unnamed user"}</p><p className="text-xs text-muted-foreground">{user.phone} · {user.active ? "Active" : "Inactive"}</p></div><Button variant="outline" size="sm" className="rounded-lg" onClick={() => toggleUser.mutate({ id: user.userId, active: !user.active })}>{user.active ? "Deactivate" : "Activate"}</Button>{user.active && <Button size="sm" className="rounded-lg" onClick={() => inviteUser.mutate(user.userId)} disabled={inviteUser.isPending}>Reset credentials</Button>}</div>)}</div> : <Empty text="No associated users." />}</section>}</CardContent></Card>;
}

function Metric({ icon, label, value }) {
  const Icon = icon;
  return <div className="partner-metric flex items-center gap-2 bg-white px-3 py-4 md:px-5"><Icon className="size-4 text-[var(--cc-primary)]" /><div><p className="text-lg font-bold">{value}</p><p className="text-[11px] text-muted-foreground">{label}</p></div></div>;
}

function Tab({ active, onClick, children }) {
  return <button type="button" onClick={onClick} className={`partner-tab whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold ${active ? "bg-[var(--cc-primary-light)] text-[var(--cc-primary)]" : "text-muted-foreground hover:bg-[var(--cc-page)]"}`}>{children}</button>;
}

function Empty({ text }) {
  return <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">{text}</div>;
}

function UserStatusFilter({ value, onChange }) {
  return <Select value={value || "ALL"} onValueChange={(next) => onChange(next === "ALL" ? "" : next)}>
    <SelectTrigger className="h-11 w-full rounded-xl border-[#eadfd8] bg-white px-3 text-sm md:w-auto"><SelectValue placeholder="All users" /></SelectTrigger>
    <SelectContent><SelectItem value="ALL">All users</SelectItem><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="INACTIVE">Inactive</SelectItem></SelectContent>
  </Select>;
}

function CredentialPanel({ data, onDismiss }) {
  const copy = async (value, label) => {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied.`);
  };
  return <div className="partner-credential-panel rounded-2xl border p-4">
    <div className="flex items-start justify-between gap-3">
      <div><p className="font-semibold">{data.reset ? "Credentials reset" : "Login credentials ready"}</p><p className="mt-1 text-xs text-muted-foreground">These credentials remain valid until they are reset again.</p></div>
      <button type="button" className="text-xs font-semibold text-muted-foreground hover:text-[var(--cc-primary)]" onClick={onDismiss}>Dismiss</button>
    </div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <button type="button" className="rounded-xl border bg-white p-3 text-left" onClick={() => copy(data.phone, "Phone")}><span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Phone</span><code className="mt-1 block text-sm font-semibold">{data.phone}</code></button>
      <button type="button" className="rounded-xl border bg-white p-3 text-left" onClick={() => copy(data.temporaryPassword, "Temporary password")}><span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Temporary password</span><code className="mt-1 block text-sm font-semibold">{data.temporaryPassword}</code></button>
    </div>
  </div>;
}

function PartnerDetail({ partner, locations, users, locationsLoading, onBack, onEdit, onToggle }) {
  const queryClient = useQueryClient();
  const available = useQuery({ ...adminLocationsOptions({ status: "ACTIVE" }), enabled: Boolean(partner.id) });
  const allUsers = useQuery(adminUsersOptions());
  const [locationId, setLocationId] = useState("");
  const [relationshipType, setRelationshipType] = useState("PRIMARY");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [userId, setUserId] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userStatus, setUserStatus] = useState("");
  const assign = useMutation({ mutationFn: () => assignPartnerLocation(partner.id, { locationId: Number(locationId), relationshipType, effectiveFrom: effectiveFrom || null, effectiveTo: effectiveTo || null }), onSuccess: () => { setLocationId(""); setEffectiveFrom(""); setEffectiveTo(""); queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "locations"] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); toast.success("Location assigned."); }, onError: (error) => toast.error(error?.response?.data || "Unable to assign location.") });
  const remove = useMutation({ mutationFn: (id) => removePartnerLocation(partner.id, id), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "locations"] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); toast.success("Location assignment deactivated."); }, onError: () => toast.error("Unable to remove assignment.") });
  const addUser = useMutation({ mutationFn: () => addPartnerUser(partner.id, Number(userId)), onSuccess: () => { setUserId(""); queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }); toast.success("User associated."); }, onError: () => toast.error("Unable to associate user.") });
  const toggleUser = useMutation({ mutationFn: ({ id, active }) => updatePartnerUser(partner.id, id, { active }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }), onError: () => toast.error("Unable to update user association.") });
  const inviteUser = useMutation({ mutationFn: (id) => invitePartnerUser(partner.id, id), onSuccess: (data) => toast.success(`Temporary credentials: ${data.phone} / ${data.temporaryPassword}`), onError: (error) => toast.error(error?.response?.data || "Unable to generate invitation.") });
  const filteredUsers = users.filter((user) => {
    const text = `${user.name || ""} ${user.phone || ""}`.toLowerCase();
    return text.includes(userSearch.toLowerCase()) && (!userStatus || (userStatus === "ACTIVE" ? user.active : !user.active));
  });
  return <Card className="min-w-0 rounded-[16px] border-[var(--cc-border)] bg-white"><CardHeader className="flex flex-wrap flex-row items-start justify-between gap-3"><Button className="w-full justify-start lg:hidden" variant="ghost" onClick={onBack}>← Back to partners</Button><div className="flex min-w-0 items-center gap-3"><div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--cc-primary-light)] text-[var(--cc-primary)]">{partner.logoUrl ? <img src={partner.logoUrl} alt="" className="size-full object-cover" /> : <Building2 className="size-6" />}</div><div className="min-w-0"><CardTitle className="truncate text-lg">{partner.displayName}</CardTitle><p className="text-xs text-muted-foreground">{partner.legalName} · {partner.partnerCode}</p></div></div><div className="flex shrink-0 gap-2"><Button variant="outline" onClick={onEdit}>Edit</Button><Button variant="outline" onClick={onToggle}>{partner.status === "ACTIVE" ? "Deactivate" : "Activate"}</Button></div></CardHeader><CardContent className="space-y-4"><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Info label="Contact" value={partner.primaryContactName} /><Info label="Email" value={partner.primaryContactEmail} /><Info label="Phone" value={partner.primaryContactPhone} /><Info label="Business" value={partner.businessType || "—"} /><Info label="Address" value={[partner.registeredAddress, partner.city, partner.state, partner.pincode].filter(Boolean).join(", ") || "—"} /><Info label="GST / PAN" value={`${partner.gstin || "GST not provided"} · ${partner.pan || "PAN not provided"}`} /></section>  <section className="hidden rounded-[14px] border border-[var(--cc-border)] p-4 lg:block"><h2 className="font-semibold">Banking</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><Info label="Account holder" value={partner.accountHolderName || "—"} /><Info label="Bank" value={partner.bankName || "—"} /><Info label="Account" value={partner.maskedAccountNumber || "—"} /><Info label="IFSC" value={partner.ifsc || "—"} /><Info label="UPI" value={partner.upiId || "—"} /></div></section><section className="rounded-[14px] border border-[var(--cc-border)] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Locations</h2><p className="text-xs text-muted-foreground">Historical assignments remain available.</p></div><div className="flex w-full gap-2 sm:w-auto">  <select className="h-10 min-w-0 flex-1 rounded-lg border px-2 text-sm sm:w-56" value={locationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Assign active location</option>{(available.data || []).filter((item) => !locations.some((link) => link.locationId === item.id && link.status === "ACTIVE")).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select className="h-10 rounded-lg border px-2 text-sm" value={relationshipType} onChange={(event) => setRelationshipType(event.target.value)}><option value="PRIMARY">Primary</option><option value="SECONDARY">Secondary</option></select><Button className="h-10" disabled={!locationId || assign.isPending} onClick={() => assign.mutate()}>Assign</Button>  </div></div><div className="mt-2 grid gap-2 sm:grid-cols-2"><Input type="date" aria-label="Effective from" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /><Input type="date" aria-label="Effective to" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} /></div>{locationsLoading ? <Loading /> : locations.length ? <div className="mt-3 space-y-2">{locations.map((link) => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--cc-page)] p-3"><div><p className="font-medium">{link.locationName}</p><p className="text-xs text-muted-foreground">{link.relationshipType} · {link.status} · from {link.effectiveFrom || "—"}</p></div>{link.status === "ACTIVE" &&   <Button variant="outline" size="sm" onClick={() => remove.mutate(link.id)}>Deactivate</Button>}</div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">No locations assigned.</p>}</section>  <section className="rounded-[14px] border border-[var(--cc-border)] p-4"><div className="flex flex-wrap items-center justify-between gap-2">  <h2 className="font-semibold">Users</h2><div className="mt-2 flex flex-wrap gap-2"><Input className="h-10 min-w-0 flex-1" placeholder="Search name or phone" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} /><select className="h-10 rounded-lg border px-2 text-sm" value={userStatus} onChange={(event) => setUserStatus(event.target.value)}><option value="">All</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></div><div className="flex w-full gap-2 sm:w-auto"><select className="h-10 min-w-0 flex-1 rounded-lg border px-2 text-sm sm:w-56" value={userId} onChange={(event) => setUserId(event.target.value)}><option value="">Associate existing user</option>{(allUsers.data || []).filter((item) => !users.some((user) => user.userId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name || item.phone}</option>)}</select><Button className="h-10" disabled={!userId || addUser.isPending} onClick={() => addUser.mutate()}>Add</Button></div>  </div>{filteredUsers.length ? <div className="mt-3 space-y-2">{filteredUsers.map((user) => <div key={user.id} className="flex items-center gap-2 rounded-lg bg-[var(--cc-page)] p-3"><Users className="size-4" /><span className="min-w-0 flex-1 truncate font-medium">{user.name || "Unnamed user"}</span><span className="text-xs text-muted-foreground">{user.phone} · {user.active ? "Active" : "Inactive"}</span>  <Button variant="ghost" size="sm" onClick={() => toggleUser.mutate({ id: user.userId, active: !user.active })}>{user.active ? "Deactivate" : "Activate"}</Button>{user.active && <Button variant="ghost" size="sm" onClick={() => inviteUser.mutate(user.userId)} disabled={inviteUser.isPending}>Invite</Button>}</div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">No associated users.</p>}</section></CardContent></Card>;
}

const partnerFormSections = [
  { title: "Basic", description: "Company identity and branding.", fields: [
    ["partnerCode","Partner code",true,"text",40], ["displayName","Display name",true,"text",200], ["legalName","Legal name",true,"text",200], ["businessType","Business type"],
  ] },
  { title: "Contact", description: "Primary contact and registered office address.", fields: [
    ["primaryContactName","Contact name",true,"text",160], ["primaryContactEmail","Contact email",true,"email",254], ["primaryContactPhone","Contact phone",true,"tel",21], ["alternateContactPhone","Alternate phone",false,"tel",21],
    ["registeredAddress","Registered address"], ["city","City"], ["state","State"], ["pincode","Pincode",false,"text",6],
  ] },
  { title: "Tax", description: "Optional tax and compliance registrations.", fields: [
    ["gstin","GSTIN",false,"text",15], ["pan","PAN",false,"text",10], ["tan","TAN"], ["fssai","FSSAI"],
  ] },
  { title: "Banking", description: "Optional settlement and payment details.", fields: [
    ["accountHolderName","Account holder"], ["bankName","Bank"], ["accountNumber","Account number",false,"password"], ["ifsc","IFSC",false,"text",11], ["upiId","UPI ID"],
  ] },
];
function validatePartnerForm(form) {
  const errors = {};
  for (const section of partnerFormSections) for (const [key,label,required,type,max] of section.fields) {
    const value = String(form[key] ?? "").trim();
    if (required && !value) errors[key] = label + " is required.";
    else if (max && value.length > max) errors[key] = "Maximum " + max + " characters.";
    else if (value && type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[key] = "Enter a valid email address.";
  }
  const rules = {
    partnerCode: [/^[A-Za-z0-9_-]+$/, "Use letters, numbers, hyphens or underscores."],
    primaryContactPhone: [/^\+?[0-9 ()-]{10,20}$/, "Enter a valid contact phone."],
    alternateContactPhone: [/^\+?[0-9 ()-]{10,20}$/, "Enter a valid alternate phone."],
    pincode: [/^\d{6}$/, "Enter a six-digit pincode."],
    gstin: [/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Enter a valid GSTIN."],
    pan: [/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Enter a valid PAN."],
    ifsc: [/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid IFSC."],
  };
  for (const [key,[pattern,message]] of Object.entries(rules)) if (String(form[key] ?? "").trim() && !pattern.test(String(form[key]).trim())) errors[key] = message;
  return errors;
}
function PartnerForm({ initial, pending, onClose, onSubmit }) {
  const [form, setForm] = useState(() => ({ ...emptyForm, ...(initial || {}), accountNumber: "", gstRegistered: Boolean(initial?.gstRegistered) }));
  const [section, setSection] = useState(0);
  const [logo, setLogo] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [logoError, setLogoError] = useState("");
  useEffect(() => {
    if (!logo) { setLogoPreview(null); return; }
    const url = URL.createObjectURL(logo);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);
  const chooseLogo = event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 2 * 1024 * 1024 || !file.size) {
      setLogoError("Choose a PNG or JPG image up to 2 MB."); return;
    }
    setLogo(file); setLogoError("");
  };
  const [errors, setErrors] = useState({});
  const [viewport, setViewport] = useState(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setViewport({ height: vv.height, center: vv.offsetTop + vv.height / 2 });
    update();
    vv.addEventListener("resize", update); vv.addEventListener("scroll", update);
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, []);
  const set = key => event => {
    let value = event.target.value;
    if (["gstin","pan","ifsc","tan","partnerCode"].includes(key)) value = value.toUpperCase();
    setForm(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: undefined }));
  };
  const submit = event => {
    event.preventDefault();
    if (pending) return;
    const invalid = validatePartnerForm(form);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      const first = partnerFormSections.findIndex(item => item.fields.some(([key]) => invalid[key]));
      setSection(first);
      toast.error("Check the highlighted fields before saving.");
      return;
    }
    const payload = Object.fromEntries(Object.keys(emptyForm).map(key => [key, typeof form[key] === "string" ? form[key].trim() : form[key]]));
    payload.gstRegistered = Boolean(form.gstRegistered);
    if (initial?.country) payload.country = initial.country;
    if (initial?.otherRegistrationDetails) payload.otherRegistrationDetails = initial.otherRegistrationDetails;
    if (logoError) { setSection(0); return; }
    onSubmit(payload, logo);
  };
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="bb-partner-form-dialog" overlayClassName="cc-company-overlay" initialFocus={false} showCloseButton={!pending} style={viewport ? {"--cc-visible-height": `${viewport.height}px`, "--cc-visible-center": `${viewport.center}px`} : undefined}>
      <DialogHeader><DialogTitle>{initial ? "Edit Partner" : "Add Partner"}</DialogTitle><DialogDescription>Complete required fields in Basic and Contact. Tax and Banking are optional.</DialogDescription></DialogHeader>
      <form noValidate onSubmit={submit} className="bb-partner-form">
        <div className="bb-partner-form-tabs" role="group" aria-label="Partner form sections">
          {partnerFormSections.map((item,index) => <button key={item.title} type="button" aria-pressed={section === index} disabled={pending} onClick={() => setSection(index)}>{item.title}{item.fields.some(([key]) => errors[key]) && <span aria-label="Contains errors"> •</span>}</button>)}
        </div>
        <div className="bb-partner-form-scroll" key={section}>
          <p className="bb-partner-section-description">{partnerFormSections[section].description}</p>
          {section === 0 && <div className="bb-partner-logo-upload"><div className="bb-partner-logo-preview">{logoPreview || initial?.logoUrl ? <img src={logoPreview || initial.logoUrl} alt="Partner logo preview" /> : <Building2 size={26} aria-hidden="true" />}</div><div className="bb-partner-logo-info"><strong>Company logo</strong><p>PNG or JPG · up to 2 MB</p><label className="bb-partner-logo-picker">{logo || initial?.logoUrl ? "Replace logo" : "Upload logo"}<input type="file" aria-label="Upload partner logo" accept="image/png,image/jpeg" disabled={pending} onChange={chooseLogo} /></label>{logo && <button type="button" disabled={pending} onClick={() => {setLogo(null);setLogoError("");}}>Undo selection</button>}{logoError && <p role="alert" className="bb-partner-field-error">{logoError} <button type="button" onClick={() => setLogoError("")}>Dismiss</button></p>}</div></div>}
          {section === 2 && <label className="bb-partner-gst"><input type="checkbox" checked={form.gstRegistered} disabled={pending} onChange={event => setForm(current => ({...current,gstRegistered:event.target.checked}))} /> GST registered</label>}
          <div className="bb-partner-field-grid">
            {partnerFormSections[section].fields.map(([key,label,required,type="text",max]) => <label key={key} className={`bb-partner-field ${["registeredAddress","legalName","displayName","accountHolderName","bankName","upiId"].includes(key) ? "bb-partner-field-wide" : ""}`}><span>{label}{required && <span className="bb-partner-required"> *</span>}</span>
              <Input type={type} required={required} value={form[key] ?? ""} onChange={set(key)} maxLength={max} disabled={pending} inputMode={key === "pincode" || key === "accountNumber" ? "numeric" : undefined} autoComplete={key === "accountNumber" ? "off" : undefined} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? "partner-error-"+key : undefined} placeholder={key === "accountNumber" && initial?.maskedAccountNumber ? initial.maskedAccountNumber : undefined} />
              {errors[key] && <span className="bb-partner-field-error" id={"partner-error-"+key}>{errors[key]}</span>}
            </label>)}
          </div>
          {section === 3 && <p className="bb-partner-section-description">{initial ? "Leave the account number blank to retain the saved number. Account numbers are masked in the directory." : "Bank account numbers are masked in the directory."}</p>}
        </div>
        <div className="bb-partner-form-footer">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" className="cc-primary-action" disabled={pending}>{pending && <Loader2 size={16} className="animate-spin" />}{pending ? "Saving…" : initial ? "Save changes" : "Create partner"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

function Field({ label, required, type = "text", value, onChange }) { return <label className="space-y-1 text-xs font-semibold"><span>{label}{required ? " *" : ""}</span><Input required={required} type={type} value={value || ""} onChange={onChange} className="h-11 rounded-[10px] font-normal" /></label>; }
function Info({ label, value }) { return <div className="partner-info-card min-w-0 rounded-lg bg-[var(--cc-page)] p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium">{value}</p></div>; }
function Loading() { return <div className="flex justify-center py-8 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" />Loading…</div>; }
