import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services";
import { useAuth } from "@/context/AuthContext";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export const Route=createFileRoute("/operator")({component:()=> <RoleGuard roles={[ROLE.OPERATOR_ADMIN,ROLE.OPERATOR_STAFF]}><OperatorPage/></RoleGuard>});
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const rupee=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n||0));
function OperatorPage(){
 const {user,setUser}=useAuth();
 const qc=useQueryClient();
 const me=useQuery({queryKey:["operator",user?.id,"me"],queryFn:async()=> (await apiClient.get("/api/operator/me")).data,enabled:!user?.mustChangePassword});
 const [selected,setSelected]=useState("");
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today);
 const [period,setPeriod]=useState(null);
 const locations=me.data?.locations||[];
 const location=locations.find(l=>String(l.id)===selected)||locations[0];
 const id=location?.id;
 const orders=useQuery({queryKey:["operator",user?.id,id,"orders"],enabled:!!id,queryFn:async()=> (await apiClient.get("/api/operator/locations/"+id+"/orders")).data});
 const review=useQuery({queryKey:["operator",user?.id,id,"commission-review",period],enabled:!!id&&!!period&&me.data?.financeAccess===true,queryFn:async()=> (await apiClient.get("/api/operator/locations/"+id+"/commission-review",{params:period})).data});
 if(user?.mustChangePassword)return <Navigate to="/change-password" replace/>;
 return <div className="min-h-screen bg-stone-50 text-stone-900"><header className="border-b bg-white"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Bro &amp; Bro · Operator Portal</p><h1 className="text-xl font-bold">{me.data?.operatorName||"Food Court Operator"}</h1></div><Button variant="outline" onClick={()=>{qc.removeQueries({queryKey:["operator"]});setUser(null);}}>Sign out</Button></div></header>
 <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">{me.isLoading?<p role="status">Loading operator workspace…</p>:me.isError?<section className="rounded-xl border bg-white p-4"><p role="alert">Operator access unavailable. Contact your Bro &amp; Bro administrator.</p><Button className="mt-2" variant="outline" onClick={()=>me.refetch()}>Retry</Button><Button className="mt-2 ml-2" variant="outline" onClick={()=>window.location.assign("/change-password")}>Change password</Button></section>:!locations.length?<p className="rounded-xl border bg-white p-4">No active food courts are assigned to your business.</p>:<>
 <section className="rounded-xl border bg-white p-4"><label className="block text-sm font-medium">Assigned food court<select className="mt-2 h-11 w-full rounded-lg border px-3 sm:max-w-sm" value={String(id)} onChange={e=>{setSelected(e.target.value);setPeriod(null);}}>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label></section>
 {me.data.financeAccess&&<section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Commission review</h2><p className="mb-3 text-xs text-stone-500">Attributed eligible orders only. Refunds, pending collections and missing-tax orders require reconciliation. This is not a payout statement.</p><form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setPeriod({from,to});}}><label className="text-sm">From<Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">To<Input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><Button type="submit">Review</Button></form>{review.isFetching?<p>Loading…</p>:review.isError?<p role="alert">Unable to load review.</p>:review.data&&<div className="mt-4 grid gap-2 sm:grid-cols-3">{[["Eligible sales",review.data.eligibleSales],["App commission",review.data.appCommission],["Space commission",review.data.spaceCommission]].map(([label,value])=><div key={label} className="rounded-lg bg-stone-100 p-3"><p className="text-xs">{label}</p><p className="text-lg font-semibold">{rupee(value)}</p></div>)}<p className="text-xs text-stone-500 sm:col-span-3">{review.data.eligibleOrders} eligible orders · {review.data.excludedOrders} excluded for review</p></div>}</section>}
 <section className="rounded-xl border bg-white p-4"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Recent attributed orders</h2><Button variant="outline" onClick={()=>orders.refetch()}>Refresh</Button></div><p className="mt-1 text-xs text-stone-500">Read-only order status for your assigned location.</p>{orders.isFetching?<p>Loading…</p>:orders.isError?<p role="alert">Unable to load orders.</p>:!orders.data?.length?<p className="py-3 text-sm">No attributed orders yet.</p>:<div className="mt-3 divide-y">{orders.data.map((o,i)=><div key={o.orderNumber||i} className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="break-all text-sm font-medium">{o.orderNumber||"Order"}</span><span className="rounded-full bg-stone-100 px-3 py-1 text-xs">{String(o.status||"").replaceAll("_"," ")}</span></div>)}</div>}</section></>}</main></div>;
}
