import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { useLocation } from "@/context/LocationContext";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route=createFileRoute("/admin/location-staff")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><StaffPage/></RoleGuard>});
const endpoint="/api/admin/location-staff";
const empty=()=>({name:"",phone:"",password:"",role:"KITCHEN_STAFF"});
const roleLabel=role=>role==="MANAGER"?"Manager":"Kitchen staff";
function StaffPage(){
 const {activeLocationId,activeLocation,isLoading}=useLocation();
 const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food courts…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a food court to manage its staff.</p>;
 return <StaffWorkspace key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>;
}
function StaffWorkspace({locationId,name,userId}){
 const qc=useQueryClient(), key=["location-staff",userId,locationId];
 const [form,setForm]=useState(empty),[creating,setCreating]=useState(false),[action,setAction]=useState(null),[password,setPassword]=useState(""),[search,setSearch]=useState("");
 const query=useQuery({queryKey:key,queryFn:async()=> (await apiClient.get(endpoint,{params:{locationId}})).data});
 const create=useMutation({mutationFn:()=>apiClient.post(endpoint,{...form,locationId},{params:{locationId}}),onSuccess:()=>{setForm(empty());setCreating(false);qc.invalidateQueries({queryKey:key});}});
 const change=useMutation({mutationFn:()=>action.type==="password"?apiClient.post(endpoint+"/"+action.id+"/password",{password},{params:{locationId}}):apiClient.patch(endpoint+"/"+action.id+"/status",{active:action.active},{params:{locationId}}),onSuccess:()=>{setAction(null);setPassword("");qc.invalidateQueries({queryKey:key});}});
 const field="flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";
 const rows=(query.data||[]).filter(x=>[x.name,x.phone,roleLabel(x.role)].some(v=>String(v||"").toLowerCase().includes(search.toLowerCase())));
 return <main className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6" data-testid="location-staff-workspace">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold">Staff management</h1><p className="text-sm text-stone-500">{name} · Managers and kitchen staff</p></div><Button onClick={()=>{setCreating(v=>!v);setForm(empty());create.reset();}}>{creating?"Close":"Add staff"}</Button></header>
 {creating&&<form className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();create.mutate();}}>
 <label className={field}>Full name<Input required maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
 <label className={field}>WhatsApp number<Input required type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
 <label className={field}>Role<select className="h-10 rounded-md border bg-white px-2" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="KITCHEN_STAFF">Kitchen staff</option><option value="MANAGER">Manager</option></select></label>
 <label className={field}>Initial password<Input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label>
 <p className="text-xs text-stone-500 sm:col-span-2">Use a unique password of at least 12 characters. Share it privately with the staff member. They sign in through Operator Login.</p>
 <Button type="submit" disabled={create.isPending||!form.name.trim()}>{create.isPending?"Creating…":"Create staff"}</Button>
 {create.isError&&<p role="alert" className="text-sm text-red-700">Could not create staff. Check phone, password and location permissions.</p>}
 </form>}
 {query.isPending?<p role="status">Loading staff…</p>:query.isError?<div role="alert" className="rounded-xl border bg-white p-4 text-sm text-red-700">Unable to load staff. <Button variant="outline" onClick={()=>query.refetch()}>Retry</Button></div>:<>
 <div className="grid grid-cols-2 gap-2"><div className="rounded-xl border bg-white p-3"><p className="text-xs text-stone-500">Active staff</p><strong className="text-xl">{query.data.filter(x=>x.active).length}</strong></div><div className="rounded-xl border bg-white p-3"><p className="text-xs text-stone-500">Inactive staff</p><strong className="text-xl">{query.data.filter(x=>!x.active).length}</strong></div></div>
 <Input aria-label="Search local staff" placeholder="Search staff" value={search} onChange={e=>setSearch(e.target.value)}/>
 <p className="text-xs text-stone-500">Only staff provisioned through this workspace can be managed here. Existing shared accounts remain under Super Admin control. Up to 500 staff shown.</p>
 {!rows.length?<p className="rounded-xl border bg-white p-4 text-sm text-stone-500">No matching staff.</p>:rows.map(x=><article key={x.id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-semibold">{x.name}</h2><p className="text-xs text-stone-500">{roleLabel(x.role)} · {x.phone}</p></div><span className="text-xs font-medium">{x.active?"Active":"Inactive"}</span></div>
 {action?.id===x.id?<form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();change.mutate();}}>
 {action.type==="password"?<label className={field}>New password<Input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>:<p className="w-full text-sm">{action.active?"Reactivate this account?":"Deactivate this account and revoke its current session?"}</p>}
 <Button type="submit" disabled={change.isPending}>Confirm</Button><Button type="button" variant="outline" onClick={()=>{setAction(null);setPassword("");}}>Cancel</Button>{change.isError&&<p role="alert" className="text-sm text-red-700">Staff update rejected.</p>}</form>:<div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>{setAction({id:x.id,type:"status",active:!x.active});change.reset();setPassword("");}}>{x.active?"Deactivate":"Reactivate"}</Button><Button size="sm" variant="outline" onClick={()=>{setAction({id:x.id,type:"password"});change.reset();setPassword("");}}>Reset password</Button></div>}
 </article>)}
 </>}
 </main>;
}
