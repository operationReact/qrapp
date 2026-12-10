import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Plus, Search, Truck, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { getMenu, patchMenuItemQuick } from "@/services/menu-service";
import {
  createVendor, getVendorCostHistory, getVendors, lookupVendorPhone, setVendorActive, setVendorCost, updateVendor,
} from "@/services/vendor-service";
import { vendorErrorMessage } from "@/services/vendor-bill-service";
import { ROLE } from "@/lib/roles";
import { RoleGuard } from "@/components/RoleGuard";
import { VendorBillsPanel } from "./vendor-bills";
import "../../styles/vendors-admin.css";

const TABS = [["suppliers", "Suppliers"], ["menu", "Menu Items"], ["bills", "Bills"], ["logins", "App Logins"]];

export const Route = createFileRoute("/admin/vendors")({
  validateSearch: (search) => ({ tab: TABS.some(([value]) => value === search.tab) ? search.tab : "suppliers" }),
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER]}><VendorsPage /></RoleGuard>,
});

const emptyForm = { vendorName: "", phoneNumber: "", alternatePhoneNumber: "", address: "" };

function VendorsPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { activeLocationId, isAllLocations } = useActiveLocation();
  const locationKey = isAllLocations ? "all" : String(activeLocationId ?? "");
  return <VendorWorkspace key={locationKey} activeLocationId={activeLocationId} isAllLocations={isAllLocations} tab={tab} navigate={navigate}/>;
}

function VendorWorkspace({activeLocationId,isAllLocations,tab,navigate}) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [lookup, setLookup] = useState(null);
  const [lookupPhone,setLookupPhone]=useState("");
  const [editingId,setEditingId]=useState(null);
  const lookupMutation = useMutation({
    mutationFn: (phone) => lookupVendorPhone(activeLocationId, phone),
    onSuccess: (result,phone) => {setLookupPhone(phone);setLookup(result);},
    onError: () => {setLookupPhone("");setLookup(null);},
  });
  const vendorsQuery = useQuery({
    queryKey: ["vendors", activeLocationId],
    queryFn: () => getVendors(activeLocationId),
    enabled: Boolean(activeLocationId) && !isAllLocations,
  });
  const menuQuery = useQuery({
    queryKey: ["vendor-menu", activeLocationId],
    queryFn: () => getMenu({ locationId: activeLocationId }),
    enabled: Boolean(activeLocationId) && !isAllLocations && tab==="menu",
  });
  // .filter(Boolean) guards against any null/undefined entries in the API
  // response so a bad row can never crash the render (e.g. vendor.id lookups below).
  const vendors = useMemo(() => (vendorsQuery.data || []).filter(Boolean), [vendorsQuery.data]);
  const selected = vendors.find((vendor) => vendor.id === selectedId) || null;
  const filtered = useMemo(() => vendors.filter((vendor) => {
    const text = `${vendor.vendorName} ${vendor.phoneNumber} ${vendor.address || ""}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (status === "ALL" || (status === "ACTIVE" ? vendor.isActive : !vendor.isActive));
  }), [vendors, query, status]);

  const saveMutation = useMutation({
    mutationFn: () => editing ? updateVendor(editingId, form, activeLocationId) : createVendor(form, activeLocationId),
    onSuccess: (vendor) => {
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      if (vendor?.id != null) setSelectedId(vendor.id);
      setShowForm(false);
      toast.success(editing ? "Supplier updated" : "Supplier created");
    },
    onError: (error) => toast.error(vendorErrorMessage(error, "Unable to save vendor")),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, active }) => setVendorActive(id, active, activeLocationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vendors"] }),
    onError: () => toast.error("Unable to update vendor status"),
  });

  function openCreate() {
    setEditing(false);
    setEditingId(null);
    saveMutation.reset();lookupMutation.reset();setLookupPhone("");
    setForm(emptyForm);
    setLookup(null);
    setShowForm(true);
  }
  function openEdit() {
    if(!selected)return;
    setEditing(true);setEditingId(selected.id);setLookup(null);setLookupPhone("");saveMutation.reset();lookupMutation.reset();
    setForm({
      vendorName: selected?.vendorName || "",
      phoneNumber: selected?.phoneNumber || "",
      alternatePhoneNumber: selected?.alternatePhoneNumber || "",
      address: selected?.address || "",
    });
    setShowForm(true);
  }

  const ready=Boolean(activeLocationId)&&!isAllLocations;
  const known=vendorsQuery.isSuccess;
  const activeCount=vendors.filter(v=>v.isActive===true).length;
  const inactiveCount=vendors.filter(v=>v.isActive===false).length;
  const visibleSelected=filtered.find(v=>v.id===selected?.id);
  const currentLookup=lookupPhone===form.phoneNumber.trim()?lookup:null;
  return <main className="admin-control-center bb-vendor-workspace">
    <nav className="bb-vendor-tabs" aria-label="Supplier management sections">{TABS.map(([value,label])=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>navigate({search:{tab:value}})}>{label}</button>)}</nav>
    {!ready?<section className="bb-vendor-panel"><EmptyState text="Select a single location using the location selector above."/></section>:
    tab==="bills"||tab==="logins"?<VendorBillsPanel key={tab} tab={tab}/>:
    tab==="menu"?vendorsQuery.isError?<div role="alert" className="bb-vendor-panel">Unable to load suppliers. <Button variant="outline" onClick={()=>vendorsQuery.refetch()}>Retry</Button></div>:menuQuery.isError?<div role="alert" className="bb-vendor-panel">Unable to load menu items. <Button variant="outline" onClick={()=>menuQuery.refetch()}>Retry</Button></div>:<MenuAssignmentsPanel vendors={vendors} activeLocationId={activeLocationId} menuItems={menuQuery.data||[]} menuLoading={menuQuery.isLoading||vendorsQuery.isLoading}/>:
    <>
      <div className="bb-vendor-stats">{[["Total suppliers",vendors.length],["Active",activeCount],["Inactive",inactiveCount]].map(([label,count])=><div key={label}><span>{label}</span><strong>{known?count:"—"}</strong></div>)}</div>
      <div className={`bb-vendor-directory-layout ${visibleSelected?"has-selection":""}`}>
        <section className="bb-vendor-panel">
          <div className="bb-vendor-heading"><h2>Supplier directory <small>{known?filtered.length:""}</small></h2><Button type="button" className="bb-vendor-primary" disabled={!ready} onClick={openCreate}><Plus size={16}/> Add Supplier</Button></div>
          <div className="bb-vendor-toolbar"><div className="bb-vendor-search"><Search size={16}/><Input aria-label="Search suppliers" placeholder="Search name or phone" value={query} onChange={e=>setQuery(e.target.value)}/></div><select aria-label="Filter supplier status" value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></div>
          {vendorsQuery.isLoading?<Loading/>:vendorsQuery.isError?<div className="bb-vendor-error" role="alert">Unable to load suppliers. <Button variant="outline" onClick={()=>vendorsQuery.refetch()}>Retry</Button></div>:filtered.length===0?<EmptyState title={vendors.length?"No matching suppliers":"No suppliers yet"} text={vendors.length?"Try a different search or status.":"Add your first supplier to this location."}/>:<div className="bb-vendor-list">{filtered.map(vendor=><button type="button" key={vendor.id} aria-pressed={selectedId===vendor.id} onClick={()=>setSelectedId(vendor.id)}><VendorAvatar name={vendor.vendorName}/><span className="bb-vendor-row-copy"><strong>{vendor.vendorName}</strong><small>{vendor.phoneNumber}</small></span><StatusPill active={vendor.isActive}/><ChevronRight size={16}/></button>)}</div>}
        </section>
        {visibleSelected&&<VendorDetail key={visibleSelected.id} vendor={visibleSelected} busy={statusMutation.isPending} onClose={()=>setSelectedId(null)} onEdit={openEdit} onToggle={()=>statusMutation.mutate({id:visibleSelected.id,active:!visibleSelected.isActive})}/>}
      </div>
    </>}
    {ready&&showForm&&<VendorForm form={form} setForm={setForm} editing={editing} pending={saveMutation.isPending} lookupPending={lookupMutation.isPending} lookup={currentLookup} error={saveMutation.error} onPhoneChange={()=>{setLookup(null);setLookupPhone("");}} onPhoneBlur={()=>{if(!editing&&form.phoneNumber.trim().length>=10&&!lookupMutation.isPending)lookupMutation.mutate(form.phoneNumber.trim());}} onClose={()=>setShowForm(false)} onSubmit={()=>saveMutation.mutate()}/>}
  </main>;
}

function VendorDetail({vendor,busy,onEdit,onToggle,onClose}) {
  return <section className="bb-vendor-panel bb-vendor-detail"><div className="bb-vendor-heading"><div className="bb-vendor-identity"><VendorAvatar name={vendor.vendorName}/><div><h2>{vendor.vendorName}</h2><StatusPill active={vendor.isActive}/></div></div><Button variant="ghost" size="sm" onClick={onClose}>Close</Button></div>
    <div className="bb-vendor-info-grid">{vendor.vendorCode&&<Info label="Supplier code" value={vendor.vendorCode}/>}<Info label="Phone" value={vendor.phoneNumber}/><Info label="Alternate phone" value={vendor.alternatePhoneNumber||"—"}/><Info label="Address" value={vendor.address||"—"}/></div>
    <p className="bb-vendor-note">Profile details are shared across linked locations. Status applies only to this location.</p>
    <div className="bb-vendor-actions"><Button variant="outline" disabled={busy} onClick={onToggle}>{vendor.isActive?"Deactivate":"Activate"}</Button><Button className="bb-vendor-primary" disabled={busy} onClick={onEdit}>Edit vendor</Button></div>
  </section>;
}

function MenuAssignmentsPanel({ vendors, activeLocationId, menuItems, menuLoading }) {
  const queryClient = useQueryClient();
  const [vendorId, setVendorId] = useState("");
  const [costItemId, setCostItemId] = useState(null);
  const [cost, setCost] = useState("");
  const vendor = vendors.find((item) => String(item.id) === vendorId) || vendors[0] || null;
  const assigned = vendor ? menuItems.filter((item) => String(item.vendorId) === String(vendor.id)) : [];
  const costItem = menuItems.find((item) => item.id === costItemId) || null;
  const costQuery = useQuery({
    queryKey: ["vendor-cost-history", vendor?.id, costItem?.id, activeLocationId],
    queryFn: () => getVendorCostHistory(vendor.id, costItem.id, activeLocationId),
    enabled: Boolean(vendor && costItem && activeLocationId),
  });
  const assignMutation = useMutation({
    mutationFn: ({ itemId, nextVendorId }) => patchMenuItemQuick(itemId, { vendorId: nextVendorId, fulfillmentType: nextVendorId ? "OUTSOURCED" : "SELF_PREPARED" }, activeLocationId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["vendor-menu", activeLocationId] }); toast.success("Menu assignment updated"); },
    onError: () => toast.error("Unable to update menu assignment"),
  });
  const costMutation = useMutation({
    mutationFn: () => setVendorCost(vendor.id, costItem.id, Number(cost), activeLocationId),
    onSuccess: () => {
      setCost("");
      queryClient.invalidateQueries({ queryKey: ["vendor-cost-history", vendor.id, costItem.id, activeLocationId] });
      toast.success("Vendor cost saved");
    },
    onError: () => toast.error("Unable to save vendor cost"),
  });
  function changeVendor(next) {
    setVendorId(next);
    setCostItemId(null);
    setCost("");
  }

  return <Card className="rounded-[20px] border-[var(--cc-border)] bg-white shadow-[0_1px_2px_rgba(20,14,10,.04),0_12px_32px_-18px_rgba(20,14,10,.2)]">
    <CardHeader className="space-y-4 border-b border-[var(--cc-divider)] pb-5">
      <div>
        <CardTitle className="text-lg">Menu items</CardTitle>
        <p className="mt-1 text-xs text-[var(--cc-secondary-text)]">Pick a vendor, assign the items they supply, then set each item's cost.</p>
      </div>
      {vendors.length === 0 ? null : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Select value={vendor ? String(vendor.id) : ""} onValueChange={changeVendor}>
            <SelectTrigger aria-label="Vendor" className="vendor-select-trigger h-11 w-full rounded-[12px] border-[var(--cc-border)]"><SelectValue placeholder="Select vendor" /></SelectTrigger>
            <SelectContent>{vendors.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.vendorName}</SelectItem>)}</SelectContent>
          </Select>
          <Badge variant="secondary" className="self-start sm:self-auto">{assigned.length} assigned</Badge>
        </div>
      )}
    </CardHeader>
    <CardContent className="p-4">
      {vendors.length === 0 ? <EmptyState text="Add a vendor first to assign menu items." /> : menuLoading ? <Loading /> : menuItems.length === 0 ? <EmptyState text="No menu items in this location." /> : (
        <div className="grid gap-2 md:grid-cols-2">
          {menuItems.map((item) => {
            const mine = vendor && String(item.vendorId) === String(vendor.id);
            const open = mine && costItem?.id === item.id;
            return (
              <div key={item.id} className={`rounded-[14px] border p-3 ${mine ? "border-[var(--cc-primary)]/25 bg-[var(--cc-primary-light)]/40" : "border-[var(--cc-border)] bg-[#FBF9F5]"}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-[var(--cc-secondary-text)]">{mine ? "Supplied by this vendor" : item.vendorId ? "Assigned to another vendor" : "In-house"}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {mine && <Button size="sm" variant="ghost" className="rounded-[10px]" onClick={() => { setCostItemId(open ? null : item.id); setCost(""); }}>{open ? "Hide cost" : "Cost"}</Button>}
                    <Button size="sm" variant={mine ? "outline" : "secondary"} className="rounded-[10px]" disabled={assignMutation.isPending} onClick={() => assignMutation.mutate({ itemId: item.id, nextVendorId: mine ? null : vendor.id })}>{mine ? "Unassign" : "Assign"}</Button>
                  </div>
                </div>
                {open && (
                  <div className="mt-3 space-y-2 border-t border-[var(--cc-divider)] pt-3">
                    <div className="flex gap-2">
                      <Input className="h-10 rounded-[10px]" type="number" min="0" step="0.01" placeholder="New cost (₹)" value={cost} onChange={(event) => setCost(event.target.value)} />
                      <Button className="h-10 rounded-[10px]" disabled={!cost || costMutation.isPending} onClick={() => costMutation.mutate()}>Save</Button>
                    </div>
                    {costQuery.data?.length ? costQuery.data.map((entry) => <div key={entry.id} className="flex justify-between rounded-[10px] bg-white px-3 py-2 text-sm"><span>₹{entry.costPrice}</span><span className="text-[var(--cc-secondary-text)]">{new Date(entry.effectiveFrom).toLocaleDateString()}</span></div>) : <p className="text-sm text-[var(--cc-muted-text)]">No cost history yet.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </CardContent>
  </Card>;
}
function VendorForm({form,setForm,editing,pending,lookupPending,lookup,error,onPhoneChange,onPhoneBlur,onClose,onSubmit}) {
  const [section,setSection]=useState("Basic");
  const [viewport,setViewport]=useState(null);
  useEffect(()=>{const vv=window.visualViewport;if(!vv)return;const update=()=>setViewport({height:vv.height,center:vv.offsetTop+vv.height/2});update();vv.addEventListener("resize",update);vv.addEventListener("scroll",update);return()=>{vv.removeEventListener("resize",update);vv.removeEventListener("scroll",update);};},[]);
  const linkedHere=!editing&&Boolean(lookup?.supplierLinkedHere);
  const assignExisting=!editing&&Boolean(lookup?.supplierExists)&&!linkedHere;
  const loginOnly=!editing&&Boolean(lookup?.loginExists)&&!lookup?.supplierExists;
  const phoneOk=/^(?:\+?91)?[6-9]\d{9}$/.test(form.phoneNumber.trim().replace(/[\s()-]/g,""));
  const busy=pending||lookupPending;
  const change=(key,value)=>setForm(current=>({...current,[key]:value}));
  const submit=e=>{e.preventDefault();if(busy||linkedHere)return;if(!form.vendorName.trim()){setSection("Basic");return;}if(!phoneOk){setSection("Contact");return;}onSubmit();};
  return <Dialog open onOpenChange={value=>{if(!value&&!pending)onClose();}}><DialogContent className="bb-vendor-dialog" initialFocus={false} showCloseButton={!pending} style={viewport?{"--vendor-vh":viewport.height+"px","--vendor-center":viewport.center+"px"}:undefined}>
    <DialogHeader><DialogTitle>{editing?"Edit Supplier":"Add Supplier"}</DialogTitle><DialogDescription>{editing?"Changes to supplier identity apply across linked locations.":"Create a supplier or link an existing supplier to this location."}</DialogDescription></DialogHeader>
    <form className="bb-vendor-form" noValidate onSubmit={submit}>
      <div className="bb-vendor-form-tabs">{["Basic","Contact"].map(item=><button type="button" key={item} aria-pressed={section===item} disabled={pending} onClick={()=>setSection(item)}>{item}</button>)}</div>
      <div className="bb-vendor-form-body">
        {section==="Basic"?<><label>Supplier name *<Input disabled={pending} value={form.vendorName} onChange={e=>change("vendorName",e.target.value)}/></label><p className="bb-vendor-note">Supplier reference is assigned automatically after creation.</p></>:<>
          <label>Phone number *<Input type="tel" autoComplete="tel" disabled={pending} value={form.phoneNumber} onChange={e=>{change("phoneNumber",e.target.value);onPhoneChange();}} onBlur={onPhoneBlur}/></label>
          {form.phoneNumber.trim()&&!phoneOk&&<p className="bb-vendor-note">Enter a valid Indian mobile number.</p>}
          {lookupPending&&<p role="status" className="bb-vendor-note">Checking existing supplier…</p>}
          {linkedHere&&<p role="alert" className="bb-vendor-error">This vendor is already added to this location.</p>}
          {assignExisting&&<p className="bb-vendor-note"><strong>{lookup.supplierName}</strong> already exists. Linking retains the existing name, phone and address.</p>}
          {loginOnly&&<p className="bb-vendor-note">This phone has an existing login. Manage vendor access from App Logins.</p>}
          <label>Alternate phone (optional)<Input type="tel" disabled={pending} value={form.alternatePhoneNumber} onChange={e=>change("alternatePhoneNumber",e.target.value)}/></label>
          <label>Address (optional)<Textarea rows={3} disabled={pending} value={form.address} onChange={e=>change("address",e.target.value)}/></label>
        </>}
        {error&&<p role="alert" className="bb-vendor-error">{vendorErrorMessage(error,"Unable to save vendor")}</p>}
      </div>
      <div className="bb-vendor-form-footer"><Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>{section==="Basic"?<Button type="button" className="bb-vendor-primary" disabled={pending||!form.vendorName.trim()} onClick={()=>setSection("Contact")}>Continue <ChevronRight size={16}/></Button>:<Button type="submit" className="bb-vendor-primary" disabled={busy||linkedHere||!phoneOk||!form.vendorName.trim()}>{pending?"Saving…":editing?"Save changes":assignExisting?"Link vendor":"Create vendor"}</Button>}</div>
    </form>
  </DialogContent></Dialog>;
}
function Info({label,value}) {return <div><span>{label}</span><strong>{value}</strong></div>;}
function vendorInitials(name="") {return String(name||"").trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("").toUpperCase()||"V";}
function VendorAvatar({name}) {return <span className="bb-vendor-avatar">{vendorInitials(name)}</span>;}
function StatusPill({active}) {return <span className="bb-vendor-status" data-active={String(active)}>{active===true?"Active":active===false?"Inactive":"Unknown"}</span>;}
function EmptyState({title,text}) {return <div className="bb-vendor-empty"><span><Truck size={24}/></span>{title&&<strong>{title}</strong>}<p>{text}</p></div>;}
function Loading() {return <div className="bb-vendor-empty" role="status"><Loader2 className="animate-spin" size={20}/>Loading…</div>;}
