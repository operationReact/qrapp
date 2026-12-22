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
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import ExpenseBills, { money, shortDate, today } from "@/components/admin/ExpenseBills";
import ExpenseHistory from "@/components/admin/ExpenseHistory";
import { EXPENSE_CATEGORIES as categories, monthRange, periodRange } from "@/lib/expenseBills";

export const Route=createFileRoute("/admin/location-expenses")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><LocationExpenses/></RoleGuard>});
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
 const [view,setView]=useState(()=>({period:"month",range:periodRange("month",today())}));
 const [form,setForm]=useState(empty),[showForm,setShowForm]=useState(false),[showContribution,setShowContribution]=useState(false);
 const key=["location-expenses",userId,locationId];
 const profitability=useQuery({queryKey:[...key,"profitability",view.range],enabled:showContribution,queryFn:async()=> (await apiClient.get(endpoint+"/profitability",{params:{locationId,...view.range}})).data});
 // A bill can be dated outside the period on screen, so say where it went.
 const added=({amount,date})=>{
  qc.invalidateQueries({queryKey:key});
  const outside=date<view.range.from||date>view.range.to;
  toast.success(`${money(amount)} added to expenses`,outside?{description:`Dated ${shortDate(date)}`,duration:8000,action:{label:"Show",onClick:()=>setView({period:"custom",range:monthRange(date,today())})}}:undefined);
 };
 const save=useMutation({mutationFn:()=>apiClient.post(endpoint,form,{params:{locationId}}),onSuccess:()=>{added({amount:form.amount,date:form.expenseDate});setForm(empty());setShowForm(false);}});
 const field="flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";
 return <main data-testid="location-expense-ledger" className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6">
  <h1 className="sr-only">Bills &amp; Expenses for {name}</h1>
  <ExpenseBills locationId={locationId} userId={userId} onApproved={added} onManual={()=>setShowForm(true)}/>
  <ExpenseHistory locationId={locationId} baseKey={key} period={view.period} range={view.range} onPeriod={(period,range)=>setView({period,range})} onChanged={()=>qc.invalidateQueries({queryKey:key})}/>
  <details className="rounded-xl border bg-white" onToggle={e=>setShowContribution(e.currentTarget.open)}><summary className="cursor-pointer p-4 text-sm font-semibold">Estimated operating contribution</summary>{showContribution&&<ProfitabilitySummary query={profitability}/>}</details>
  {showForm&&<Dialog open onOpenChange={o=>{if(!o)setShowForm(false);}}><DialogContent className="w-[calc(100%-1rem)] max-w-md p-4"><DialogTitle>Add an expense without a bill</DialogTitle>
  <form className="grid grid-cols-2 gap-3" onSubmit={e=>{e.preventDefault();save.mutate();}}>
   <label className={field}>Amount (₹)<Input type="number" inputMode="decimal" min="0.01" max="999999999999.99" step="0.01" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
   <label className={field}>Date<Input type="date" required max={today()} value={form.expenseDate} onChange={e=>setForm({...form,expenseDate:e.target.value})}/></label>
   <label className={field+" col-span-2"}>What was it for?<Input required maxLength={240} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <label className={field+" col-span-2"}>Category<select className="h-10 rounded-md border bg-white px-2 text-sm" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   {save.isError&&<p role="alert" className="col-span-2 text-sm text-red-700">Expense not saved. Check values and location access.</p>}
   <Button className="col-span-2 h-11" type="submit" disabled={save.isPending||!form.description.trim()}>{save.isPending?"Saving…":"Save expense"}</Button>
  </form></DialogContent></Dialog>}
 </main>;
}

function ProfitabilitySummary({query}){
 if(query.isPending)return <p role="status" className="text-sm">Loading profitability estimate…</p>;
 if(query.isError)return <section className="rounded-xl border bg-white p-4" role="alert">Profitability estimate unavailable. <Button variant="outline" onClick={()=>query.refetch()}>Retry</Button></section>;
 const p=query.data;
 return <section data-testid="location-profitability" className="space-y-3 px-4 pb-4">
  <div><p className="text-xs text-stone-500">Eligible attributed sales only, excluding customer tax. Not a final profit &amp; loss statement.</p></div>
  <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Estimated contribution after recorded overhead</p><p className="text-2xl font-bold">{p.estimateAvailable?money(p.estimatedContribution):"Not enough cost data"}</p></div>
  <dl className="divide-y text-sm">{[["Eligible sales",p.eligibleSales],["Estimated item cost",p.estimatedItemCost],["Platform commission",p.platformCommission],["Space commission",p.spaceCommission],["Recorded overhead",p.recordedOverhead]].map(([label,value])=><div className="flex justify-between gap-2 py-2" key={label}><dt>{label}</dt><dd className="font-medium">{money(value)}</dd></div>)}</dl>
  <p className="text-xs text-stone-600">{p.eligibleOrders} eligible orders · {p.excludedOrders} excluded attributed orders · {p.missingCostLines} missing cost lines · {p.estimatedCostLines} lines without captured costs.</p>
  <p className="text-xs text-stone-600">Ingredients, packaging and recorded commissions ({money(p.potentiallyOverlappingExpenses)}) are shown in the expense ledger but not deducted again here to avoid potential overlap. Refunds, gateway fees, add-on costs, inventory adjustments and unrecorded expenses still need reconciliation. Unattributed orders are not included.</p>
 </section>;
}
