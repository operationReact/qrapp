import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { useLocation } from "@/context/LocationContext";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route=createFileRoute("/admin/location-expenses")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><LocationExpenses/></RoleGuard>});
const categories={INGREDIENTS:"Ingredients",PACKAGING:"Packaging",SALARIES:"Salaries",UTILITIES:"Utilities",RENT:"Rent",MAINTENANCE:"Maintenance",TRANSPORT:"Transport",COMMISSION:"Commission",OTHER:"Other"};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n||0));
const empty=()=>({expenseDate:today(),category:"INGREDIENTS",amount:"",description:""});
const endpoint="/api/admin/location-expenses";
function LocationExpenses(){
 const {activeLocationId,activeLocation,isLoading}=useLocation();
 const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food courts…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a specific food court to manage its operating expenses.</p>;
 return <ExpenseLedger key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>;
}
function ExpenseLedger({locationId,name,userId}){
 const qc=useQueryClient();
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today);
 const [range,setRange]=useState(()=>({from:today().slice(0,7)+"-01",to:today()}));
 const [form,setForm]=useState(empty),[showForm,setShowForm]=useState(false),[voidId,setVoidId]=useState(null),[reason,setReason]=useState("");
 const key=["location-expenses",userId,locationId];
 const query=useQuery({queryKey:[...key,range],queryFn:async()=> (await apiClient.get(endpoint,{params:{locationId,...range}})).data});
 const save=useMutation({mutationFn:()=>apiClient.post(endpoint,form,{params:{locationId}}),onSuccess:()=>{setForm(empty());setShowForm(false);qc.invalidateQueries({queryKey:key});}});
 const cancel=useMutation({mutationFn:()=>apiClient.post(endpoint+"/"+voidId+"/void",{reason},{params:{locationId}}),onSuccess:()=>{setVoidId(null);setReason("");qc.invalidateQueries({queryKey:key});}});
 const field="flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";
 return <main data-testid="location-expense-ledger" className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold">Operating expenses</h1><p className="text-sm text-stone-500">{name} · INR</p></div><Button onClick={()=>setShowForm(v=>!v)}>{showForm?"Close form":"Add expense"}</Button></header>
  <form className="grid grid-cols-2 items-end gap-2 rounded-xl border bg-white p-3 sm:grid-cols-3" onSubmit={e=>{e.preventDefault();setRange({from,to});}}>
   <label className={field}>From<Input type="date" value={from} max={to} required onChange={e=>setFrom(e.target.value)}/></label>
   <label className={field}>To<Input type="date" value={to} min={from} required onChange={e=>setTo(e.target.value)}/></label>
   <Button className="col-span-2 sm:col-span-1" variant="outline" type="submit">Apply dates</Button>
  </form>
  {showForm&&<form className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();save.mutate();}}>
   <label className={field}>Expense date<Input type="date" required max={today()} value={form.expenseDate} onChange={e=>setForm({...form,expenseDate:e.target.value})}/></label>
   <label className={field}>Category<select className="h-10 rounded-md border bg-white px-2" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label className={field}>Amount (₹)<Input type="number" min="0.01" max="999999999999.99" step="0.01" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
   <label className={field}>Description<Input required maxLength={240} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <Button type="submit" disabled={save.isPending||!form.description.trim()}>{save.isPending?"Saving…":"Save expense"}</Button>
   {save.isError&&<p role="alert" className="text-sm text-red-700">Expense not saved. Check values and location access.</p>}
  </form>}
  {query.isPending?<p role="status">Loading expenses…</p>:query.isError?<div role="alert" className="rounded-xl border bg-white p-4 text-sm text-red-700">Unable to load expenses. Check food court access. <Button variant="outline" onClick={()=>query.refetch()}>Retry</Button></div>:<>
   <section className="rounded-xl border bg-white p-4"><p className="text-sm text-stone-500">Recorded operating expenses</p><p className="mt-1 text-2xl font-bold">{money(query.data.total)}</p><p className="mt-1 text-xs text-stone-500">Voided entries excluded. Expense totals are not net profit or a tax return.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{query.data.categories.map(c=><div className="flex justify-between gap-2 rounded-lg bg-stone-50 p-2 text-sm" key={c.category}><span>{categories[c.category]||c.category}</span><strong>{money(c.amount)}</strong></div>)}</div></section>
   <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Expense history</h2><p className="text-xs text-stone-500">Showing up to the latest {query.data.listLimit} entries for the selected period; totals include all entries.</p>
   {!query.data.expenses.length?<p className="py-4 text-sm text-stone-500">No expenses recorded.</p>:query.data.expenses.map(x=><article key={x.id} className="border-b py-3 last:border-0"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words text-sm font-semibold">{x.description}</p><p className="text-xs text-stone-500">{x.expenseDate} · {categories[x.category]||x.category}</p></div><strong className="shrink-0 text-sm">{money(x.amount)}</strong></div>{x.voidedAt?<p className="text-xs text-stone-500">Voided: {x.voidReason}</p>:voidId===x.id?<form className="mt-2 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();cancel.mutate();}}><Input aria-label="Reason for voiding" required maxLength={240} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for voiding"/><Button type="submit" disabled={cancel.isPending||!reason.trim()}>Confirm void</Button><Button type="button" variant="outline" onClick={()=>setVoidId(null)}>Cancel</Button>{cancel.isError&&<p role="alert" className="text-sm text-red-700">Unable to void expense.</p>}</form>:<Button className="mt-2" size="sm" variant="outline" onClick={()=>{setVoidId(x.id);setReason("");cancel.reset();}}>Void entry</Button>}</article>)}</section>
  </>}
 </main>;
}
