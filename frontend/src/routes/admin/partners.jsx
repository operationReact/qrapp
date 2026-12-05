import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, CreditCard, Loader2, MapPin, Plus, Search, ShieldCheck, Users, X, EllipsisVertical, ArrowLeft, Pencil, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import "@/styles/control-center-compact.css";
import { getPartnerLogoUrl, getPartnerDisplayName, getPartnerReference, hasDistinctPartnerLegalName, normalizePartnerPhone, rememberPartnerCredential, forgetPartnerCredential } from "@/lib/partnerBranding";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { adminLocationsOptions } from "@/query/options/management";
import {
  assignPartnerLocation, createPartner, getPartner, getPartnerLocations, getPartnerUsers,
  getPartners, createPartnerUser, invitePartnerUser, removePartnerLocation, setPartnerStatus,
  updatePartner, updatePartnerUser, getHightechDemoStatus, setHightechDemoEnabled, deleteHightechDemo, executeHightechDemo,
} from "@/services/partner-service";

export const Route = createFileRoute("/admin/partners")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><PartnersPage /></RoleGuard>,
});

const emptyForm = {
  legalName: "", displayName: "", primaryContactName: "",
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
  // Page-lifetime memory only; never persist plaintext credentials to browser storage.
  const [credentials,setCredentials]=useState({});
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
    && `${partner.displayName} ${getPartnerReference(partner)} ${partner.partnerCode} ${partner.primaryContactName}`.toLowerCase().includes(query.toLowerCase()));
  const save = useMutation({
    mutationFn: ({ id, payload, logo }) => id ? updatePartner(id, payload, logo) : createPartner(payload, logo),
    onSuccess: (partner) => {
      queryClient.invalidateQueries({ queryKey: ["partners"] });
      queryClient.invalidateQueries({ queryKey: ["partner", partner.id] });
      setSelectedId(partner.id); setFormOpen(false); setEditing(null);
      toast.success(editing ? "Partner updated." : "Partner created.");
    },
    onError: (error) => toast.error(error?.response?.status === 409 ? "Unable to save due to a conflict. Please refresh and retry." : apiErrorMessage(error, "Unable to save partner.")),
  });
  const status = useMutation({
    mutationFn: ({ id, value }) => setPartnerStatus(id, value),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["partners"] }); queryClient.invalidateQueries({ queryKey: ["partner", selectedId] }); toast.success("Partner status updated."); },
    onError: () => toast.error("Unable to update partner status."),
  });
  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = () => { setEditing(selected.data); setFormOpen(true); };
  return <main className={`partner-admin-page admin-control-center mx-auto min-h-screen w-full max-w-[1440px] space-y-5 bg-[var(--cc-page)] p-4 pb-10 text-[var(--cc-text)] md:p-6 ${selectedId ? "partner-selected" : ""}`}>
    <div className="bb-partner-directory-heading bb-partner-directory-only"><div><h1>Partners</h1><p>{partnersQuery.isLoading ? "Loading partners…" : partnersQuery.isError ? "Directory unavailable" : `${(partnersQuery.data || []).length} ${(partnersQuery.data || []).length === 1 ? "business partner" : "business partners"}`}</p></div><Button onClick={openCreate} className="cc-primary-action"><Plus size={16} /> Add Partner</Button></div>
    <div className={`bb-partner-workspace ${selectedId ? "has-selection" : ""}`}>
      <Card className={`bb-partner-directory rounded-[16px] border-[var(--cc-border)] bg-white ${selectedId ? "hidden lg:block" : ""}`}><CardContent className="bb-partner-directory-content"><div className="bb-partner-search relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--cc-muted-text)]" /><Input className="h-11 pl-9" aria-label="Search partner or code" placeholder="Search partner or code" value={query} onChange={(event) => setQuery(event.target.value)} /></div><select aria-label="Filter partners by status" className="bb-partner-status-filter h-10 w-full rounded-lg border px-2 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select>{partnersQuery.isLoading ? <Loading /> : partnersQuery.isError ? <p role="alert" className="bb-partner-empty">Unable to load partners. <button type="button" onClick={() => partnersQuery.refetch()}>Retry</button></p> : filtered.length ? <div className="space-y-2">{filtered.map((partner) => <button type="button" key={partner.id} onClick={() => setSelectedId(partner.id)} className={`w-full rounded-[14px] border p-3 text-left ${selectedId === partner.id ? "border-[var(--cc-primary)] bg-[var(--cc-primary-light)]" : "border-[var(--cc-border)] hover:bg-[var(--cc-page)]"}`}><div className="flex items-center justify-between gap-2"><span className="bb-partner-list-identity"><PartnerLogo partner={partner}/><span>{getPartnerDisplayName(partner)}</span></span><Badge variant={partner.status === "ACTIVE" ? "default" : "secondary"}>{partner.status}</Badge></div><p className="bb-partner-code">{getPartnerReference(partner)} · {partner.locationCount} {partner.locationCount === 1 ? "location" : "locations"}</p></button>)}</div> : <div className="bb-partner-empty"><Building2 size={24} aria-hidden="true" /><strong>{query || statusFilter ? "No matching partners" : "No partners yet"}</strong><p>{query || statusFilter ? "Try another search or status." : "Add a business partner to get started."}</p></div>}</CardContent></Card>
      {selected.data ? <PremiumPartnerDetail key={selected.data.id} partner={selected.data} locations={locations.data || []} users={users.data || []} locationsLoading={locations.isLoading} locationsReady={locations.isSuccess} locationsError={locations.isError} usersReady={users.isSuccess} usersError={users.isError} retryLocations={()=>locations.refetch()} retryUsers={()=>users.refetch()} statusBusy={status.isPending} credentials={credentials[selected.data.id]||{}} onCredential={data=>setCredentials(old=>rememberPartnerCredential(old,selected.data.id,data))} onForgetCredential={phone=>setCredentials(old=>forgetPartnerCredential(old,selected.data.id,phone))} onBack={() => setSelectedId(null)} onEdit={openEdit} onToggle={() => status.mutate({ id: selected.data.id, value: selected.data.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" })} /> : selectedId ? <section className="bb-partner-surface"><Button variant="outline" onClick={()=>setSelectedId(null)}>All partners</Button>{selected.isError?<p role="alert">Unable to load partner. <Button variant="outline" onClick={()=>selected.refetch()}>Retry</Button></p>:<Loading/>}</section> : null}
    </div>
    {formOpen && <PartnerForm initial={editing} pending={save.isPending} onClose={() => setFormOpen(false)} onSubmit={(payload, logo) => save.mutate({ id: editing?.id, payload, logo })} />}
  </main>;
}

function PartnerLogo({partner,preview}) {
  const src=preview||getPartnerLogoUrl(partner);
  const [failed,setFailed]=useState([]);
  const fallback=getPartnerLogoUrl({...partner,logoUrl:null});
  const actual=[src,fallback].find(url=>url&&!failed.includes(url));
  return <span className="bb-partner-identity-logo">{actual?<img key={actual} src={actual} alt={getPartnerDisplayName(partner)+" logo"} onError={()=>setFailed(old=>[...old,actual])}/>:<Building2 size={23} aria-hidden="true"/>}</span>;
}

function PremiumPartnerDetail({ partner, locations, users, locationsLoading, locationsReady, locationsError, usersReady, usersError, retryLocations, retryUsers, statusBusy, credentials, onCredential, onForgetCredential, onBack, onEdit, onToggle }) {
  const queryClient = useQueryClient();
  const available = useQuery({ ...adminLocationsOptions({ status: "ACTIVE" }), enabled: Boolean(partner.id) });
  const [tab, setTab] = useState("overview");
  const [menuOpen,setMenuOpen]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(false);
  const [datesOpen,setDatesOpen]=useState(false);
  const [locationId, setLocationId] = useState("");
  const [relationshipType, setRelationshipType] = useState("PRIMARY");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userStatus, setUserStatus] = useState("");
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [credentialOpen,setCredentialOpen]=useState(null);
  const [userAction,setUserAction]=useState(null);
  const [newUser, setNewUser] = useState({ name: "", phone: "", role: "PARTNER_USER" });
  const assign = useMutation({ mutationFn: () => assignPartnerLocation(partner.id, { locationId: Number(locationId), relationshipType, effectiveFrom: effectiveFrom || null, effectiveTo: effectiveTo || null }), onSuccess: () => { setLocationId(""); setEffectiveFrom(""); setEffectiveTo(""); setDatesOpen(false); queryClient.invalidateQueries({ queryKey: ["partner", partner.id] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); queryClient.invalidateQueries({queryKey:["admin","locations"]}); queryClient.invalidateQueries({queryKey:["admin","locations-page"]}); toast.success("Location assigned."); }, onError: (error) => toast.error(apiErrorMessage(error, "Unable to assign location.")) });
  const remove = useMutation({ mutationFn: (id) => removePartnerLocation(partner.id, id), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["partner", partner.id] }); queryClient.invalidateQueries({ queryKey: ["partners"] }); queryClient.invalidateQueries({queryKey:["admin","locations"]}); queryClient.invalidateQueries({queryKey:["admin","locations-page"]}); toast.success("Location assignment deactivated."); }, onError: () => toast.error("Unable to remove assignment.") });
  const toggleUser = useMutation({ mutationFn: ({ id, active }) => updatePartnerUser(partner.id, id, { active }), onSuccess: (_,request) => {if(!request.active){onForgetCredential(request.phone);setCredentialOpen(null);} queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }); toast.success("User access updated."); }, onError: () => toast.error("Unable to update user association.") });
  const inviteUser = useMutation({ gcTime:0, mutationFn: (id) => invitePartnerUser(partner.id, id), onSuccess: (data) => {onCredential(data);setCredentialOpen(normalizePartnerPhone(data.phone));toast.success("Password reset.");}, onError: (error) => toast.error(apiErrorMessage(error, "Unable to reset credentials.")) });
  const createUser = useMutation({ gcTime:0, mutationFn: () => createPartnerUser(partner.id,{...newUser,name:newUser.name.trim(),phone:normalizePartnerPhone(newUser.phone)}), onSuccess: (data) => { onCredential(data);setCredentialOpen(normalizePartnerPhone(data.phone));queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }); setCreateUserOpen(false); setNewUser({ name: "", phone: "", role: "PARTNER_USER" });setUserSearch("");setUserStatus("");toast.success("Partner user created."); }, onError: (error) => toast.error(partnerUserError(error)) });
  useEffect(()=>{if(createUser.isSuccess)createUser.reset();},[createUser.isSuccess]);
  useEffect(()=>{if(inviteUser.isSuccess)inviteUser.reset();},[inviteUser.isSuccess]);
  const filteredUsers = users.filter((user) => `${user.name || ""} ${user.phone || ""}`.toLowerCase().includes(userSearch.toLowerCase()) && (!userStatus || (userStatus === "ACTIVE" ? user.active : !user.active)));
  const activeLocations = locations.filter((location) => location.status === "ACTIVE");
  const activeUsers = users.filter((user) => user.active);
  const history=locations.filter(link=>link.status!=="ACTIVE");
  const availableLocations=(available.data||[]).filter(item=>item.active===true&&!activeLocations.some(link=>String(link.locationId)===String(item.id)));
  const target=availableLocations.find(item=>String(item.id)===locationId);
  const primaryConflict=relationshipType==="PRIMARY"&&target?.partnerId!=null&&String(target.partnerId)!==String(partner.id);
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const invalidDates=Boolean(effectiveTo&&effectiveTo<(effectiveFrom||today));
  const assignBusy=assign.isPending||remove.isPending;
  const canAssign=partner.status==="ACTIVE"&&locationsReady&&!locationsError&&available.isSuccess&&!!target&&!primaryConflict&&!invalidDates&&!assignBusy;
  const contact=[["Contact person",partner.primaryContactName],["Email",partner.primaryContactEmail],["Phone",partner.primaryContactPhone],["Alternate phone",partner.alternateContactPhone]];
  const address=[partner.registeredAddress,partner.city,partner.state,partner.pincode].filter(Boolean).join(", ");
  const tax=[["GST registration",partner.gstRegistered?"Registered":"Not marked as registered"],["GSTIN",partner.gstin],["PAN",partner.pan],["TAN",partner.tan],["FSSAI",partner.fssai]];
  const compliance=partner.gstRegistered&&!partner.gstin?"GSTIN missing":"Review";
  return <section className="bb-partner-profile bb-partner-surface">
    <div className="bb-partner-profile-top"><button type="button" className="bb-partner-back" onClick={onBack}><ArrowLeft size={16}/> All partners</button>
      <div className="bb-partner-profile-actions"><Button variant="outline" size="sm" onClick={onEdit} disabled={statusBusy}><Pencil size={14}/> Edit</Button>
        <div className="bb-partner-overflow"><Button variant="outline" size="icon" aria-label="Partner actions" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><EllipsisVertical size={18}/></Button>{menuOpen&&<div className="bb-partner-action-popup"><button type="button" disabled={statusBusy} onClick={()=>{setMenuOpen(false);if(window.confirm((partner.status==="ACTIVE"?"Deactivate ":"Activate ")+partner.displayName+"?"))onToggle();}}>{partner.status==="ACTIVE"?"Deactivate partner":"Activate partner"}</button></div>}</div>
      </div></div>
    <div className="bb-partner-profile-identity"><PartnerLogo partner={partner}/><div className="bb-partner-profile-name"><h2>{getPartnerDisplayName(partner)}</h2>{hasDistinctPartnerLegalName(partner)&&<p>{partner.legalName}</p>}<span className="bb-partner-code">Partner code: {getPartnerReference(partner)}</span></div><span className="bb-partner-active-status" data-active={partner.status==="ACTIVE"}>{partner.status==="ACTIVE"?"Active":"Inactive"}</span></div>
    <div className="bb-partner-metrics"><Metric icon={MapPin} label="Locations" value={locationsReady&&!locationsError?activeLocations.length:"—"}/><Metric icon={Users} label="Active users" value={usersReady&&!usersError?activeUsers.length:"—"}/><Metric icon={CreditCard} label="Compliance" value={compliance}/></div>
    <div className="bb-partner-profile-tabs" role="group" aria-label="Partner profile sections"><Tab active={tab==="overview"} onClick={()=>setTab("overview")}>Overview</Tab><Tab active={tab==="locations"} onClick={()=>setTab("locations")}>Locations</Tab><Tab active={tab==="users"} onClick={()=>setTab("users")}>Users</Tab></div>
    <div className="bb-partner-profile-body">
    {partner.partnerCode === "URBANWRK-E69AB3F33DDF4762B940" && <HightechDemoControls partnerId={partner.id}/>}
    {tab==="overview"&&<div className="bb-partner-overview-sections">
      <section><h3>Company information</h3><div className="bb-partner-info-rows"><Info label="Business type" value={partner.businessType}/><Info label="Legal name" value={partner.legalName}/><Info label="Partner code" value={getPartnerReference(partner)}/><Info label="Registered address" value={address}/></div></section>
      <section><h3>Contact details</h3><div className="bb-partner-info-rows">{contact.map(([label,value])=><Info key={label} label={label} value={value}/>)}</div></section>
      <section><h3>Tax & compliance</h3><p className="bb-partner-note">Registration details are shown as recorded; this is not a compliance certification.</p><div className="bb-partner-info-rows">{tax.map(([label,value])=><Info key={label} label={label} value={value}/>)}</div></section>
      <section><h3>Banking</h3><div className="bb-partner-info-rows">{[["Account holder",partner.accountHolderName],["Bank",partner.bankName],["Account number",partner.maskedAccountNumber],["IFSC",partner.ifsc],["UPI ID",partner.upiId]].map(([label,value])=><Info key={label} label={label} value={value}/>)}</div></section>
    </div>}
    {tab==="locations"&&<section className="bb-partner-assignment">
      <h3>Assign operating location</h3><p className="bb-partner-note">Choose any available operating location. This partner is managed across all locations.</p>
      <label className="bb-partner-control"><span>Operating location</span><select value={locationId} disabled={assignBusy||!locationsReady||locationsError||!available.isSuccess||partner.status!=="ACTIVE"} onChange={e=>setLocationId(e.target.value)}><option value="">{available.isLoading?"Loading locations…":"Select operating location"}</option>{availableLocations.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {available.isError&&<p role="alert">Unable to load locations. <Button variant="outline" onClick={()=>available.refetch()}>Retry</Button></p>}
      {available.isSuccess&&locationsReady&&!locationsError&&!availableLocations.length&&<p className="bb-partner-note">No unassigned active locations available.</p>}
      <fieldset className="bb-partner-relationships" disabled={assignBusy||partner.status!=="ACTIVE"}><legend>Relationship type</legend>{[["PRIMARY","Primary partner","Main workplace management partner."],["SECONDARY","Secondary partner","Additional partner for this location."]].map(([type,title,description])=><label key={type}><input type="radio" name="partner-relationship" checked={relationshipType===type} onChange={()=>setRelationshipType(type)}/><span><strong>{title}</strong><small>{description}</small></span></label>)}</fieldset>
      <details className="bb-partner-date-options" open={datesOpen} onToggle={e=>setDatesOpen(e.currentTarget.open)}><summary>Effective dates (optional)</summary><div className="bb-partner-dates"><label className="bb-partner-control"><span>Effective from (optional)</span><Input type="date" value={effectiveFrom} disabled={assignBusy} onChange={e=>setEffectiveFrom(e.target.value)}/><small>Defaults to today</small></label><label className="bb-partner-control"><span>Effective to (optional)</span><Input type="date" min={effectiveFrom||today} value={effectiveTo} disabled={assignBusy} onChange={e=>setEffectiveTo(e.target.value)}/><small>Blank means ongoing</small></label></div></details>
      {primaryConflict&&<p role="alert" className="bb-partner-note">This location already has a primary partner. Choose Secondary or review the existing assignment.</p>}
      {invalidDates&&<p role="alert" className="bb-partner-note">End date must not precede the start date.</p>}
      {partner.status!=="ACTIVE"&&<p className="bb-partner-note">Activate the partner before assigning a location.</p>}
      <Button className="cc-primary-action bb-partner-assign" disabled={!canAssign} onClick={()=>assign.mutate()}>{assign.isPending?"Assigning…":"Assign Location"}</Button>
      <h3>Active assignments</h3>
      {locationsError?<p role="alert">Unable to load assignments. <Button variant="outline" onClick={retryLocations}>Retry</Button></p>:locationsLoading?<Loading/>:activeLocations.length?<div className="bb-partner-assignment-list">{activeLocations.map(link=><div key={link.id}><MapPin size={18}/><span><strong>{link.locationName}</strong><small>{link.relationshipType==="PRIMARY"?"Primary":"Secondary"} · {link.effectiveFrom||"—"}{link.effectiveTo?" to "+link.effectiveTo:" · Ongoing"}</small></span><Button variant="outline" size="sm" disabled={assignBusy} onClick={()=>{if(window.confirm("Deactivate this location assignment?"))remove.mutate(link.id);}}>Deactivate</Button></div>)}</div>:<Empty text="No locations assigned."/>}
      {locationsReady&&!locationsError&&history.length>0&&<><button type="button" className="bb-partner-back" onClick={()=>setHistoryOpen(v=>!v)} aria-expanded={historyOpen}>{historyOpen?"Hide":"Show"} assignment history ({history.length})</button>{historyOpen&&<div className="bb-partner-assignment-list">{history.map(link=><div key={link.id}><MapPin size={18}/><span><strong>{link.locationName}</strong><small>{link.relationshipType} · {link.status} · {link.effectiveFrom||"—"} – {link.effectiveTo||"—"}</small></span></div>)}</div>}</>}
    </section>}
    {tab==="users"&&<section className="bb-partner-users">
      <div className="bb-partner-users-heading"><div><h3>Partner users</h3><p className="bb-partner-note">{usersReady&&!usersError?activeUsers.length+" active · "+users.length+" total":"Manage partner access"}</p></div><Button className="cc-primary-action" disabled={partner.status!=="ACTIVE"||!usersReady||usersError||!locationsReady||locationsError||!activeLocations.length||createUser.isPending} onClick={()=>{createUser.reset();setNewUser({name:"",phone:"",role:"PARTNER_USER"});setCreateUserOpen(true);}}><Plus size={15}/> New user</Button></div>
      {locationsReady&&!locationsError&&!activeLocations.length&&<p className="bb-partner-note">Assign an operating location before creating a user. <button className="bb-partner-back" type="button" onClick={()=>setTab("locations")}>Assign location</button></p>}
      {createUserOpen&&<CreatePartnerUserDialog partnerName={getPartnerDisplayName(partner)} value={newUser} onChange={setNewUser} pending={createUser.isPending} error={createUser.error} onClose={()=>{setCreateUserOpen(false);createUser.reset();}} onSubmit={()=>createUser.mutate()}/>}
      <div className="bb-partner-users-toolbar"><div className="bb-partner-user-search"><Search size={16}/><Input aria-label="Search partner users" placeholder="Search name or phone" value={userSearch} onChange={e=>setUserSearch(e.target.value)}/></div><select aria-label="User status" value={userStatus} onChange={e=>setUserStatus(e.target.value)}><option value="">All users</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></div>
      {usersError?<p role="alert">Unable to load users. <Button variant="outline" onClick={retryUsers}>Retry</Button></p>:!usersReady?<Loading/>:filteredUsers.length?<div className="bb-partner-users-list">{filteredUsers.map(user=>{
        const phone=normalizePartnerPhone(user.phone);
        const saved=credentials[phone];
        const active=Boolean(user.active)&&user.userActive!==false;
        const role=user.role==="PARTNER_ADMIN"?"Partner admin":user.role==="PARTNER_USER"?"Partner user":"Role unavailable";
        return <article key={user.id} className="bb-partner-user-row"><div className="bb-partner-user-identity"><span className="bb-partner-user-avatar">{(user.name||"U").trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("").toUpperCase()}</span><div><strong>{user.name||"Unnamed user"}</strong><small>{user.phone}</small><small>{role}</small></div><span className="bb-partner-active-status" data-active={active}>{active?"Active":"Inactive"}</span><div className="bb-partner-overflow"><Button size="icon" variant="ghost" aria-label={"Actions for "+user.name} aria-expanded={userAction===user.id} disabled={toggleUser.isPending||inviteUser.isPending} onClick={()=>setUserAction(old=>old===user.id?null:user.id)}><EllipsisVertical size={18}/></Button>{userAction===user.id&&<div className="bb-partner-action-popup"><button type="button" onClick={()=>{setUserAction(null);if(window.confirm((user.active?"Deactivate":"Activate")+" access for this user?"))toggleUser.mutate({id:user.userId,phone:user.phone,active:!user.active});}}>{user.active?"Deactivate":"Activate"} access</button>{active&&partner.status==="ACTIVE"&&<button type="button" onClick={()=>{setUserAction(null);if(window.confirm("Reset this user's password? The existing password will stop working."))inviteUser.mutate(user.userId);}}>Reset password</button>}</div>}</div></div>
        {active&&saved&&partner.status==="ACTIVE"&&<><button type="button" className="bb-partner-credential-toggle" aria-expanded={credentialOpen===phone} onClick={()=>setCredentialOpen(old=>old===phone?null:phone)}><KeyRound size={15}/> {credentialOpen===phone?"Hide login credentials":"View login credentials"}</button>{credentialOpen===phone&&<CredentialPanel key={phone+saved.temporaryPassword} data={saved}/>}</>}
        {active&&!saved&&<p className="bb-partner-note">Password is not retained after leaving this page. Reset only if a new password is needed.</p>}
        </article>;
      })}</div>:<Empty text={users.length?"No matching users.":"No associated users yet."}/>}
      {Object.entries(credentials).filter(([phone])=>!users.some(user=>normalizePartnerPhone(user.phone)===phone)).map(([phone,data])=><div key={phone} className="bb-partner-user-row"><p className="bb-partner-note">New credentials — refreshing user directory.</p><CredentialPanel data={data}/></div>)}
    </section>}</div></section>;
}

function Metric({ icon, label, value }) {
  const Icon = icon;
  return <div className="bb-partner-metric"><Icon size={17}/><strong>{value}</strong><small>{label}</small></div>;
}

function Tab({ active, onClick, children }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className="bb-partner-profile-tab">{children}</button>;
}

function Empty({ text }) {
  return <div className="bb-partner-compact-empty">{text}</div>;
}

function partnerUserError(error) {
  const message=apiErrorMessage(error,"Unable to save user.");
  return ({phone_taken:"This phone number is already registered.",invalid_phone_number:"Enter a valid Indian mobile number.",partner_location_required:"Assign an operating location first.",partner_inactive:"Activate the partner first."})[message]||message;
}

function CreatePartnerUserDialog({partnerName,value,onChange,pending,error,onClose,onSubmit}) {
  const [viewport,setViewport]=useState(null);
  useEffect(()=>{const vv=window.visualViewport;if(!vv)return;const update=()=>setViewport({height:vv.height,center:vv.offsetTop+vv.height/2});update();vv.addEventListener("resize",update);vv.addEventListener("scroll",update);return()=>{vv.removeEventListener("resize",update);vv.removeEventListener("scroll",update);};},[]);
  const validPhone=Boolean(normalizePartnerPhone(value.phone));
  const validName=Boolean(value.name.trim())&&value.name.trim().length<=160;
  return <Dialog open onOpenChange={open=>{if(!open&&!pending)onClose();}}><DialogContent className="bb-partner-form-dialog bb-partner-user-dialog" overlayClassName="cc-company-overlay" initialFocus={false} showCloseButton={!pending} style={viewport?{"--cc-visible-height":viewport.height+"px","--cc-visible-center":viewport.center+"px"}:undefined}>
    <DialogHeader><DialogTitle>Create partner user</DialogTitle><DialogDescription>Create login access for {partnerName}.</DialogDescription></DialogHeader>
    <form className="bb-partner-form" noValidate onSubmit={e=>{e.preventDefault();if(!pending&&validName&&validPhone)onSubmit();}}>
      <div className="bb-partner-form-scroll">
        <label className="bb-partner-field"><span>Full name *</span><Input autoComplete="name" maxLength={160} value={value.name} disabled={pending} onChange={e=>onChange({...value,name:e.target.value})}/></label>
        <label className="bb-partner-field"><span>WhatsApp number *</span><Input type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" value={value.phone} disabled={pending} maxLength={22} aria-invalid={!!value.phone&&!validPhone} onChange={e=>onChange({...value,phone:e.target.value})}/>{value.phone&&!validPhone&&<small className="bb-partner-field-error">Enter a valid Indian mobile number.</small>}</label>
        <fieldset className="bb-partner-relationships" disabled={pending}><legend>Partner role</legend>{[["PARTNER_USER","Partner user","View access"],["PARTNER_ADMIN","Partner admin","Manage access"]].map(([role,title,desc])=><label key={role}><input type="radio" name="new-partner-role" checked={value.role===role} onChange={()=>onChange({...value,role})}/><span><strong>{title}</strong><small>{desc}</small></span></label>)}</fieldset>
        <p className="bb-partner-note"><KeyRound size={14} style={{display:"inline",verticalAlign:"middle"}}/> A password is generated automatically. Copy it before leaving Partner Management.</p>
        {error&&<p role="alert" className="bb-partner-field-error">{partnerUserError(error)}</p>}
      </div><div className="bb-partner-form-footer"><Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button><Button type="submit" className="cc-primary-action" disabled={pending||!validPhone||!validName}>{pending?"Creating…":"Create user"}</Button></div>
    </form>
  </DialogContent></Dialog>;
}

function CredentialPanel({data}) {
  const [visible,setVisible]=useState(false);
  const copy=async(value,label)=>{try{await navigator.clipboard.writeText(value);toast.success(label+" copied.");}catch{setVisible(true);toast.error("Clipboard unavailable. Select and copy the displayed text manually.");}};
  return <div className="bb-partner-credentials"><strong>Login credentials</strong><p className="bb-partner-note">Available on this page until reset or access is deactivated. Share securely.</p>
    <div className="bb-partner-credential-row"><div><small>WhatsApp number</small><code>{data.phone}</code></div><Button variant="ghost" size="icon" aria-label="Copy WhatsApp number" onClick={()=>copy(data.phone,"Number")}><Copy size={16}/></Button></div>
    <div className="bb-partner-credential-row"><div><small>Generated password</small><code>{visible?data.temporaryPassword:"••••••••••••"}</code></div><Button variant="ghost" size="icon" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={16}/>:<Eye size={16}/>}</Button><Button variant="ghost" size="icon" aria-label="Copy password" onClick={()=>copy(data.temporaryPassword,"Password")}><Copy size={16}/></Button></div>
    <Button type="button" variant="outline" onClick={()=>copy("WhatsApp number: "+data.phone+"\nPassword: "+data.temporaryPassword,"Credentials")}><Copy size={15}/> Copy login details</Button>
  </div>;
}

const partnerFormSections = [
  { title: "Basic", description: "Company identity and branding.", fields: [
    ["displayName","Display name",true,"text",200], ["legalName","Legal name",true,"text",200], ["businessType","Business type"],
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
    if (["gstin","pan","ifsc","tan"].includes(key)) value = value.toUpperCase();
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
    // The resolved display fallback is never written as an uploaded S3 asset.
    payload.logoUrl = initial?.storedLogoUrl ?? "";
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
          {section === 2 && <label className="bb-partner-gst"><input type="checkbox" checked={form.gstRegistered} disabled={pending} onChange={event => setForm(current => ({...current,gstRegistered:event.target.checked}))} /> GST registered</label>}
          <div className="bb-partner-field-grid">
            {partnerFormSections[section].fields.map(([key,label,required,type="text",max]) => <label key={key} className={`bb-partner-field ${["registeredAddress","legalName","displayName","businessType","accountHolderName","bankName","upiId"].includes(key) ? "bb-partner-field-wide" : ""}`}><span>{label}{required && <span className="bb-partner-required"> *</span>}</span>
              <Input type={type} required={required} value={form[key] ?? ""} onChange={set(key)} maxLength={max} disabled={pending} inputMode={key === "pincode" || key === "accountNumber" ? "numeric" : undefined} autoComplete={key === "accountNumber" ? "off" : undefined} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? "partner-error-"+key : undefined} placeholder={key === "accountNumber" && initial?.maskedAccountNumber ? initial.maskedAccountNumber : undefined} />
              {errors[key] && <span className="bb-partner-field-error" id={"partner-error-"+key}>{errors[key]}</span>}
            </label>)}
          </div>
          {section === 0 && <div className="bb-partner-logo-upload"><div className="bb-partner-logo-preview"><PartnerLogo key={logoPreview||initial?.logoUrl||"empty"} partner={initial} preview={logoPreview}/></div><div className="bb-partner-logo-info"><strong>Company logo</strong><p>PNG or JPG · up to 2 MB</p><label className="bb-partner-logo-picker">{logo || initial?.logoUrl ? "Replace logo" : "Upload logo"}<input type="file" aria-label="Upload partner logo" accept="image/png,image/jpeg" disabled={pending} onChange={chooseLogo} /></label>{logo && <button type="button" disabled={pending} onClick={() => {setLogo(null);setLogoError("");}}>Undo selection</button>}{logoError && <p role="alert" className="bb-partner-field-error">{logoError} <button type="button" onClick={() => setLogoError("")}>Dismiss</button></p>}</div></div>}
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

function Info({ label, value }) { return <div className="bb-partner-info-row"><span>{label}</span><strong>{value || "Not provided"}</strong></div>; }
function Loading() { return <div className="flex justify-center py-8 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" />Loading…</div>; }

function HightechDemoControls({partnerId}) {
  const qc=useQueryClient();
  const key=["partner",partnerId,"hightech-demo"];
  const status=useQuery({queryKey:key,queryFn:()=>getHightechDemoStatus(partnerId),retry:false});
  const [confirm,setConfirm]=useState("");
  const [deleteOpen,setDeleteOpen]=useState(false);
  const update=useMutation({mutationFn:(enabled)=>setHightechDemoEnabled(partnerId,enabled),onSuccess:()=>{qc.invalidateQueries({queryKey:key});toast.success("Demo access updated.");},onError:e=>toast.error(apiErrorMessage(e,"Unable to update demo."))});
  const remove=useMutation({mutationFn:()=>deleteHightechDemo(partnerId,confirm),onSuccess:()=>{setConfirm("");setDeleteOpen(false);qc.invalidateQueries({queryKey:key});toast.success("Demo dataset removed.");},onError:e=>toast.error(apiErrorMessage(e,"Unable to remove demo."))});
  const generate=useMutation({mutationFn:()=>executeHightechDemo(partnerId),onSuccess:data=>{qc.setQueryData(key,data);qc.invalidateQueries({queryKey:key});toast.success("Demo data generated. Enable it to show it in the partner workspace.");},onError:e=>toast.error(apiErrorMessage(e,"Unable to generate demo data."))});
  const info=status.data;
  const busy=update.isPending||remove.isPending||generate.isPending;
  return <section className="mb-4 rounded-xl border bg-white p-4 space-y-3" aria-label="Hi-Tech City demo controls">
    <div className="flex items-center justify-between gap-3"><div><p className="text-xs text-muted-foreground">UrbanWrk · demonstration only</p><h3 className="font-semibold">Hi-Tech City</h3></div><Badge variant="secondary">{status.isLoading?"Checking":status.isError?"Unavailable":!info?.provisioned?"Not provisioned":info.enabled?"Enabled":"Disabled"}</Badge></div>
    <p className="text-sm text-muted-foreground">Synthetic database records are isolated from live ordering, payments and accounts. Disabling hides demo access without deleting data.</p>
    {status.isError?<Button size="sm" variant="outline" onClick={()=>status.refetch()}>Retry</Button>:info?.provisioned?<div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||(!info.enabled&&!info.featureEnabled)} onClick={()=>update.mutate(!info.enabled)}>{info.enabled?"Disable demo":"Enable demo"}</Button><Button size="sm" variant="outline" disabled={busy||info.enabled} onClick={()=>setDeleteOpen(true)}>Delete demo data</Button></div>:<Button size="sm" disabled={busy||!status.isSuccess} onClick={()=>generate.mutate()}>{generate.isPending?"Generating demo data…":"Execute / Generate demo data"}</Button>}
    {info?.provisioned&&!info.featureEnabled&&<p className="text-xs text-muted-foreground">Server activation is disabled. Demo access cannot be enabled until release validation is complete.</p>}
    <Dialog open={deleteOpen} onOpenChange={open=>{setDeleteOpen(open);if(!open)setConfirm("");}}><DialogContent><DialogHeader><DialogTitle>Delete Hi-Tech City demo?</DialogTitle><DialogDescription>This permanently removes the isolated demo dataset, not live UrbanWrk records. Type Hi-Tech City to confirm.</DialogDescription></DialogHeader><Input value={confirm} onChange={e=>setConfirm(e.target.value)} aria-label="Confirm demo location name"/><div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setDeleteOpen(false)}>Cancel</Button><Button variant="destructive" disabled={busy||confirm!=="Hi-Tech City"||info?.enabled!==false} onClick={()=>remove.mutate()}>Delete demo data</Button></div></DialogContent></Dialog>
  </section>;
}
