import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE, hasRole } from "@/lib/roles";
import OwnerAccounting from "@/components/admin/OwnerAccounting";
import { useLocation } from "@/context/LocationContext";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { CaretRightIcon } from "@phosphor-icons/react";
import "@/styles/expense-khata.css";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useOperatorView } from "@/hooks/useOperatorView";
import ExpenseBills, { shortDate, today } from "@/components/admin/ExpenseBills";
import ExpenseHistory, { ExpenseCover } from "@/components/admin/ExpenseHistory";
import { EXPENSE_CATEGORIES as categories, monthRange, periodRange, rupees as money } from "@/lib/expenseBills";

export const Route=createFileRoute("/admin/location-expenses")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><LocationExpenses/></RoleGuard>});
const empty=()=>({expenseDate:today(),category:"INGREDIENTS",amount:"",description:""});
const endpoint="/api/admin/location-expenses";
function LocationExpenses(){
 const {activeLocationId,activeLocation,isLoading,availableLocations,setActiveLocation}=useLocation();
 const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food courts…</p>;
 if(hasRole(user,ROLE.SUPER_ADMIN))return <OwnerAccounting key={user?.id??user?.info?.id} userId={user?.id??user?.info?.id} locationId={activeLocationId} locations={availableLocations||[]} onLocation={setActiveLocation} locationLedger={activeLocationId!=null?<ExpenseLedger key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>:null}/>;
 if(activeLocationId==null)return <p className="p-4">Select a specific food court to manage its operating expenses.</p>;
 return <ExpenseLedger key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>;
}
function ExpenseLedger({locationId,name,userId}){
 const qc=useQueryClient();
 const [range,setRange]=useState(()=>periodRange("month",today()));
 const operatorView=useOperatorView();
 const [form,setForm]=useState(empty),[showForm,setShowForm]=useState(false),[showContribution,setShowContribution]=useState(false);
 const key=["location-expenses",userId,locationId];
 const profitability=useQuery({queryKey:[...key,"profitability",range],enabled:showContribution,queryFn:async()=> (await apiClient.get(endpoint+"/profitability",{params:{locationId,...range}})).data});
 // A bill can be dated outside the period on screen, so say where it went.
 const added=({amount,date})=>{
  qc.invalidateQueries({queryKey:key});
  qc.invalidateQueries({queryKey:["owner-accounting",userId]});
  const outside=date<range.from||date>range.to;
  toast.success(`${money(amount)} added to expenses`,outside?{description:`Dated ${shortDate(date)}`,duration:8000,action:{label:"Show",onClick:()=>setRange(monthRange(date,today()))}}:undefined);
 };
 const save=useMutation({mutationFn:()=>apiClient.post(endpoint,form,{params:{locationId}}),onSuccess:()=>{added({amount:form.amount,date:form.expenseDate});setForm(empty());setShowForm(false);}});
 return <main data-testid="location-expense-ledger" className="kh kh-page">
  <h1 className="sr-only">Bills &amp; Expenses for {name}</h1>
  <ExpenseCover locationId={locationId} baseKey={key} range={range} onRange={setRange}/>
  <ExpenseBills locationId={locationId} userId={userId} onApproved={added} onManual={()=>setShowForm(true)}/>
  <ExpenseHistory locationId={locationId} baseKey={key} range={range} onChanged={()=>{qc.invalidateQueries({queryKey:key});qc.invalidateQueries({queryKey:["owner-accounting",userId]});}}/>
  {!operatorView&&<details className="kh-more" onToggle={e=>setShowContribution(e.currentTarget.open)}><summary>Estimated operating contribution<CaretRightIcon weight="bold"/></summary>{showContribution&&<ProfitabilitySummary query={profitability}/>}</details>}
  {showForm&&<Dialog open onOpenChange={o=>{if(!o)setShowForm(false);}}><DialogContent className="kh kh-sheet sm:max-w-md"><DialogTitle className="kh-title">Type an expense</DialogTitle>
  <form className="kh-fields" style={{marginTop:0}} onSubmit={e=>{e.preventDefault();save.mutate();}}>
   <label className="kh-field">Amount (₹)<input type="number" inputMode="decimal" min="0.01" max="999999999999.99" step="0.01" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
   <label className="kh-field">Date<input type="date" required max={today()} value={form.expenseDate} onChange={e=>setForm({...form,expenseDate:e.target.value})}/></label>
   <label className="kh-field kh-wide">What was it for?<input required maxLength={240} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <label className="kh-field kh-wide">Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   {save.isError&&<p role="alert" className="kh-error kh-wide">Expense not saved. Check the details and try again.</p>}
   <button className="kh-btn kh-go kh-wide" type="submit" disabled={save.isPending||!form.description.trim()}>{save.isPending?"Saving…":"Save expense"}</button>
  </form></DialogContent></Dialog>}
 </main>;
}

function ProfitabilitySummary({query}){
 if(query.isPending)return <p role="status" className="text-sm">Loading profitability estimate…</p>;
 if(query.isError)return <section className="rounded-xl border bg-white p-4" role="alert">Profitability estimate unavailable. <Button variant="outline" onClick={()=>query.refetch()}>Retry</Button></section>;
 const p=query.data;
 return <section data-testid="location-profitability" className="space-y-3 pb-4">
  <div><p className="text-xs kh-soft">Eligible attributed sales only, excluding customer tax. Not a final profit &amp; loss statement.</p></div>
  <div className="rounded-xl bg-white p-3"><p className="text-xs kh-soft">Estimated contribution after recorded overhead</p><p className="text-2xl font-bold">{p.estimateAvailable?money(p.estimatedContribution):"Not enough cost data"}</p></div>
  <dl className="divide-y text-sm">{[["Eligible sales",p.eligibleSales],["Estimated item cost",p.estimatedItemCost],["Platform commission",p.platformCommission],["Space commission",p.spaceCommission],["Recorded overhead",p.recordedOverhead]].map(([label,value])=><div className="flex justify-between gap-2 py-2" key={label}><dt>{label}</dt><dd className="font-medium">{money(value)}</dd></div>)}</dl>
  <p className="text-xs kh-soft">{p.eligibleOrders} eligible orders · {p.excludedOrders} excluded attributed orders · {p.missingCostLines} missing cost lines · {p.estimatedCostLines} lines without captured costs.</p>
  <p className="text-xs kh-soft">Ingredients, packaging and recorded commissions ({money(p.potentiallyOverlappingExpenses)}) are shown in the expense ledger but not deducted again here to avoid potential overlap. Refunds, gateway fees, add-on costs, inventory adjustments and unrecorded expenses still need reconciliation. Unattributed orders are not included.</p>
 </section>;
}
