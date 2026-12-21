import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {RoleGuard} from "@/components/RoleGuard";
import {ROLE,hasRole} from "@/lib/roles";
import {useLocation} from "@/context/LocationContext";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/services";
import {Dialog,DialogContent,DialogTitle,DialogClose} from "@/components/ui/dialog";
import {Search,Plus,UserRound,KeyRound,Power,X,UsersRound} from "lucide-react";
import {toast} from "sonner";
import "@/styles/admin-team.css";

export const Route=createFileRoute("/admin/location-staff")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><StaffPage/></RoleGuard>});
const endpoint="/api/admin/location-staff";
const empty=()=>({name:"",phone:"",password:"",role:"KITCHEN_STAFF"});
const roleLabel=role=>role==="MANAGER"?"Manager":"Kitchen staff";
const validPassword=p=>p===p.trim()&&p.length>=12&&new TextEncoder().encode(p).length<=72;
const validPhone=p=>/^(?:\+91|91)?[6-9]\d{9}$/.test(p.replace(/\s/g,""));
function StaffPage(){
 const {activeLocationId,isLoading}=useLocation();
 const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food courts…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a food court to manage its staff.</p>;
 if(!hasRole(user,[ROLE.ADMIN,ROLE.SUPER_ADMIN],activeLocationId))return <p role="alert" className="p-4">Access denied for this food court.</p>;
 return <StaffWorkspace key={String(activeLocationId)} locationId={activeLocationId} userId={user?.id??user?.info?.id}/>;
}
function StaffWorkspace({locationId,userId}){
 const qc=useQueryClient(),key=["location-staff",userId,locationId];
 const [form,setForm]=useState(empty),[creating,setCreating]=useState(false),[action,setAction]=useState(null),[password,setPassword]=useState(""),[search,setSearch]=useState(""),[filter,setFilter]=useState("ALL");
 const query=useQuery({queryKey:key,queryFn:async()=> (await apiClient.get(endpoint,{params:{locationId}})).data});
 const create=useMutation({mutationFn:()=>apiClient.post(endpoint,{...form,name:form.name.trim(),phone:form.phone.replace(/\s/g,""),locationId},{params:{locationId}}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});setForm(empty());setCreating(false);toast.success("Staff account created");}});
 const change=useMutation({mutationFn:()=>action.type==="password"?apiClient.post(endpoint+"/"+action.id+"/password",{password},{params:{locationId}}):apiClient.patch(endpoint+"/"+action.id+"/status",{active:action.active},{params:{locationId}}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});toast.success(action.type==="password"?"Password reset":action.active?"Staff reactivated":"Staff deactivated");setAction(null);setPassword("");}});
 const all=Array.isArray(query.data)?query.data:[];
 const rows=all.filter(x=>(filter==="ALL"||(filter==="ACTIVE"?x.active:!x.active))&&[x.name,x.phone,roleLabel(x.role)].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase())));
 const startCreate=()=>{setForm(empty());create.reset();setCreating(true)};
 const startAction=(x,type)=>{setAction({id:x.id,name:x.name,type,active:!x.active});change.reset();setPassword("")};
 const closeCreate=()=>{if(!create.isPending){setCreating(false);setForm(empty());create.reset()}};
 const closeAction=()=>{if(!change.isPending){setAction(null);setPassword("");change.reset()}};
 const set=(name,value)=>setForm(prev=>({...prev,[name]:value}));
 return <main className="bb-team" data-testid="location-staff-workspace">
  <div className="bb-team-toolbar"><div><strong>Staff directory</strong><small>Managers &amp; kitchen staff</small></div><button className="bb-team-primary" onClick={startCreate}><Plus size={17}/> Add staff</button></div>
  <div className="bb-team-stats" aria-label="Staff status filters">{[["ALL","Total",all.length],["ACTIVE","Active",all.filter(x=>x.active).length],["INACTIVE","Inactive",all.filter(x=>!x.active).length]].map(([id,label,count])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}><strong>{query.isPending||query.isError?"—":count}</strong><span>{label}</span></button>)}</div>
  <div className="bb-team-search"><Search size={17}/><input aria-label="Search local staff" placeholder="Search by name, phone or role" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button aria-label="Clear search" onClick={()=>setSearch("")}><X size={16}/></button>}</div>
  {query.isPending?<p className="bb-team-empty" role="status">Loading staff…</p>:query.isError?<div className="bb-team-empty" role="alert">Unable to load staff. <button onClick={()=>query.refetch()}>Retry</button></div>:!rows.length?<div className="bb-team-empty"><UsersRound size={28}/><strong>{all.length?"No matching staff":"No staff added yet"}</strong><p>{all.length?"Try another search or filter.":"Add a manager or kitchen staff member to get started."}</p>{!all.length&&<button className="bb-team-primary" onClick={startCreate}>Add staff</button>}</div>:<section className="bb-team-list" aria-label="Staff directory">
    {rows.map(x=><article key={x.id} className="bb-team-person"><div className="bb-team-avatar"><UserRound size={19}/></div><div className="bb-team-person-copy"><strong>{x.name}</strong><small>{roleLabel(x.role)} · {x.phone}</small></div><span className="bb-team-status" data-status={x.active?"PRESENT":"INACTIVE"}>{x.active?"Active":"Inactive"}</span><div className="bb-team-row-actions"><button onClick={()=>startAction(x,"password")}><KeyRound size={14}/> Reset password</button><button onClick={()=>startAction(x,"status")}><Power size={14}/> {x.active?"Deactivate":"Reactivate"}</button></div></article>)}
  </section>}
  <details className="bb-team-info"><summary>Staff access &amp; account management</summary><p>Only staff created in this workspace can be managed here. Existing shared accounts remain under Super Admin control. Up to 500 staff shown.</p></details>
  <Dialog open={creating} onOpenChange={next=>{if(!next)closeCreate()}}><DialogContent className="bb-ap-dialog bb-team-dialog" showCloseButton={false}>
    <header className="bb-ap-heading"><div><DialogTitle>Add staff</DialogTitle><p>Create a location-scoped account</p></div><DialogClose className="bb-ap-icon" aria-label="Close add staff" disabled={create.isPending}><X size={20}/></DialogClose></header>
    <form className="bb-team-form" onSubmit={e=>{e.preventDefault();if(!create.isPending&&validPhone(form.phone)&&validPassword(form.password))create.mutate()}}>
      <label>Full name<input required maxLength={120} autoComplete="name" placeholder="Staff member name" value={form.name} onChange={e=>set("name",e.target.value)}/></label>
      <label>WhatsApp number<input required type="tel" autoComplete="tel" placeholder="10-digit mobile number" value={form.phone} onChange={e=>set("phone",e.target.value)}/></label>
      <fieldset><legend>Role</legend><div className="bb-team-options">{["KITCHEN_STAFF","MANAGER"].map(r=><button type="button" key={r} aria-pressed={form.role===r} onClick={()=>set("role",r)}>{roleLabel(r)}</button>)}</div></fieldset>
      <label>Initial password<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={form.password} onChange={e=>set("password",e.target.value)}/></label>
      <p className="bb-team-hint">Use a unique password of at least 12 characters. Share privately; staff sign in through Operator Login.</p>
      {create.isError&&<p role="alert" className="bb-team-error">Could not create staff. Check phone, password and location permissions.</p>}
      <button className="bb-team-primary" type="submit" disabled={create.isPending||!form.name.trim()||!validPhone(form.phone)||!validPassword(form.password)}>{create.isPending?"Creating…":"Create staff"}</button>
    </form>
  </DialogContent></Dialog>
  <Dialog open={!!action} onOpenChange={next=>{if(!next)closeAction()}}><DialogContent className="bb-ap-dialog bb-team-dialog bb-team-action-dialog" showCloseButton={false}>
    <header className="bb-ap-heading"><div><DialogTitle>{action?.type==="password"?"Reset password":action?.active?"Reactivate account":"Deactivate account"}</DialogTitle><p>{action?.name}</p></div><DialogClose className="bb-ap-icon" aria-label="Close staff action" disabled={change.isPending}><X size={20}/></DialogClose></header>
    {action&&<form className="bb-team-form" onSubmit={e=>{e.preventDefault();if(!change.isPending)change.mutate()}}>
      {action.type==="password"?<label>New password<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>:<p>{action.active?"Restore access to this account?":"Deactivate this account and revoke its current session?"}</p>}
      {change.isError&&<p role="alert" className="bb-team-error">Staff update rejected. Please check access and try again.</p>}
      <div className="bb-team-options"><button type="button" disabled={change.isPending} onClick={closeAction}>Cancel</button><button className="bb-team-primary" type="submit" disabled={change.isPending||(action.type==="password"&&!validPassword(password))}>{change.isPending?"Saving…":"Confirm"}</button></div>
    </form>}
  </DialogContent></Dialog>
 </main>;
}
