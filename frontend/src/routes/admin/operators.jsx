import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/admin/operators")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><OperatorsPage /></RoleGuard>,
});
const base = "/api/admin/operating-models";
const key = ["admin", "operating-models"];
const field = "w-full min-w-0 h-11 rounded-lg border border-stone-300 bg-white px-3 text-sm";
const card = "rounded-xl border border-stone-200 bg-white p-4 sm:p-5 min-w-0";
const empty = { legalName: "", contactName: "", contactPhone: "" };
function message(error) {
  const data = error?.response?.data;
  return typeof data === "string" ? data : data?.message || "Unable to save. Refresh and try again.";
}
function OperatorsPage() {
  const qc = useQueryClient();
  const operators = useQuery({queryKey:[...key,"operators"],queryFn:async()=> (await apiClient.get(base+"/operators")).data});
  const locations = useQuery({queryKey:[...key,"locations"],queryFn:async()=> (await apiClient.get(base+"/locations")).data});
  const [form,setForm]=useState(empty);
  const [selected,setSelected]=useState(null);
  const create=useMutation({mutationFn:()=>apiClient.post(base+"/operators",form),onSuccess:()=>{setForm(empty);qc.invalidateQueries({queryKey:key});}});
  const rows=locations.data||[];
  const location=rows.find(l=>String(l.id)===selected);
  return <main className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-6">
    <header><p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Business management</p><h1 className="text-2xl font-bold text-stone-900">Food Court Operators</h1><p className="mt-1 text-sm text-stone-600">Separate outsourced operations from corporate partners and procurement suppliers.</p></header>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className={card}><h2 className="font-semibold">Operator directory</h2><p className="mb-3 text-sm text-stone-500">Independent businesses managing Bro & Bro food courts.</p>
      {operators.isError?<p role="alert" className="text-sm text-red-700">Unable to load operators. <Button variant="outline" onClick={()=>operators.refetch()}>Retry</Button></p>:operators.isLoading?<p role="status">Loading…</p>:<div className="mb-4 divide-y divide-stone-100">{(operators.data||[]).length===0?<p className="py-2 text-sm text-stone-500">No operators registered yet.</p>:(operators.data||[]).map(o=><div key={o.id} className="py-2"><p className="break-words font-medium">{o.legalName}</p><p className="text-xs text-stone-500 break-words">{[o.contactName,o.contactPhone].filter(Boolean).join(" · ")}</p></div>)}</div>}
      <form className="space-y-3 border-t pt-3" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <h3 className="text-sm font-semibold">Register operator</h3>
        <label className="block text-sm">Legal business name<Input required maxLength={200} value={form.legalName} onChange={e=>setForm({...form,legalName:e.target.value})}/></label>
        <label className="block text-sm">Contact name<Input maxLength={160} value={form.contactName} onChange={e=>setForm({...form,contactName:e.target.value})}/></label>
        <label className="block text-sm">Contact phone<Input type="tel" maxLength={40} value={form.contactPhone} onChange={e=>setForm({...form,contactPhone:e.target.value})}/></label>
        {create.isError&&<p role="alert" className="text-sm text-red-700">{message(create.error)}</p>}
        {create.isSuccess&&<p role="status" className="text-sm text-green-700">Operator registered.</p>}
        <Button type="submit" disabled={!form.legalName.trim()||create.isPending||operators.isError}>Register operator</Button>
      </form></section>
      <section className={card}><h2 className="font-semibold">Food court operating model</h2><p className="mb-3 text-sm text-stone-500">Choose who operates each location and configure independent revenue-based fees.</p>
      {locations.isError?<p role="alert" className="text-sm text-red-700">Unable to load food courts. <Button variant="outline" onClick={()=>locations.refetch()}>Retry</Button></p>:<label className="block text-sm">Food court<select className={field} value={selected||""} disabled={locations.isLoading} onChange={e=>setSelected(e.target.value||null)}><option value="">Select food court</option>{rows.map(l=><option key={l.id} value={l.id}>{l.name}{l.active?"":" (Inactive)"}</option>)}</select></label>}
      {location&&<ModelForm key={location.id+":"+location.revisionId} location={location} operators={operators.data||[]} onSaved={()=>qc.invalidateQueries({queryKey:key})}/>}
      </section>
    </div>
    <section className={card}><h2 className="mb-3 font-semibold">Food court configuration overview</h2><div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{rows.map(l=><button type="button" key={l.id} onClick={()=>setSelected(String(l.id))} className="rounded-lg border p-3 text-left hover:bg-stone-50 focus-visible:outline-2"><strong className="block break-words">{l.name}</strong><span className="text-sm text-stone-600">{l.operatingModel==="SELF_OPERATED"?"Self-operated":l.operatingModel==="OPERATOR_MANAGED"?"Operator-managed":"Not configured"}</span>{l.operatorName&&<p className="mt-1 break-words text-xs">{l.operatorName} · App {l.platformCommission}% · Space {l.spaceCommission}%</p>}</button>)}</div></section>
    <OperatorAccounts operators={operators.data||[]} />
    <CommissionReview />
    <SettlementDrafts operators={operators.data||[]} locations={rows}/>
    <RefundAdjustments />
  </main>;
}
function ModelForm({location,operators,onSaved}) {
  const [model,setModel]=useState(location.operatingModel||"");
  const [operatorId,setOperatorId]=useState(location.operatorId?String(location.operatorId):"");
  const [app,setApp]=useState(location.operatingModel==="OPERATOR_MANAGED"?String(location.platformCommission):"");
  const [space,setSpace]=useState(location.operatingModel==="OPERATOR_MANAGED"?String(location.spaceCommission):"");
  const [cycle,setCycle]=useState(location.settlementCycle||"");
  const external=model==="OPERATOR_MANAGED";
  const total=Number(app)+Number(space);
  const valid=model==="SELF_OPERATED"||(external&&operatorId&&app!==""&&space!==""&&Number(app)>=0&&Number(space)>=0&&total<=100&&cycle);
  const save=useMutation({mutationFn:()=>apiClient.put(base+"/locations/"+location.id,{operatingModel:model,operatorId:external?Number(operatorId):null,platformCommission:external?app:0,spaceCommission:external?space:0,settlementCycle:external?cycle:null,expectedRevisionId:location.revisionId??null}),onSuccess:onSaved});
  return <form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();if(valid)save.mutate();}}>
    <label className="block text-sm">Operating model<select required className={field} value={model} onChange={e=>setModel(e.target.value)}><option value="">Select operating model</option><option value="SELF_OPERATED">Self-operated by Bro & Bro</option><option value="OPERATOR_MANAGED">Operator-managed</option></select></label>
    {external&&<><label className="block text-sm">Food Court Operator<select required className={field} value={operatorId} onChange={e=>setOperatorId(e.target.value)}><option value="">Select registered operator</option>{operators.map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm">App commission (%)<Input type="number" min="0" max="100" step=".01" required value={app} onChange={e=>setApp(e.target.value)}/></label><label className="block text-sm">Space commission (%)<Input type="number" min="0" max="100" step=".01" required value={space} onChange={e=>setSpace(e.target.value)}/></label></div>
      <label className="block text-sm">Settlement cycle<select required className={field} value={cycle} onChange={e=>setCycle(e.target.value)}><option value="">Select cycle</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
      <p className="rounded-lg bg-stone-100 p-3 text-sm">Combined commission: <strong>{total.toFixed(2)}%</strong> of eligible sales revenue, not profit.</p></>}
    {model==="SELF_OPERATED"&&<p className="rounded-lg bg-stone-100 p-3 text-sm">Bro & Bro operates this location directly. No internal app or space commission.</p>}
    <p className="text-xs text-stone-500">Configuration only. Saving does not change existing orders, tax treatment, access rights or trigger settlements.</p>
    {save.isError&&<p role="alert" className="text-sm text-red-700">{message(save.error)} <Button type="button" variant="outline" onClick={onSaved}>Refresh</Button></p>}
    <Button type="submit" disabled={!valid||save.isPending}>Save operating model</Button>
  </form>;
}

const accountEmpty = {name:"",phone:"",password:"",role:"OPERATOR_ADMIN"};
function OperatorAccounts({operators}) {
  const qc=useQueryClient();
  const [id,setId]=useState("");
  const [form,setForm]=useState(accountEmpty);
  const accounts=useQuery({queryKey:[...key,"accounts",id],enabled:!!id,queryFn:async()=> (await apiClient.get(base+"/operators/"+id+"/accounts")).data});
  const create=useMutation({mutationFn:()=>apiClient.post(base+"/operators/"+id+"/accounts",form),onSuccess:()=>{setForm(accountEmpty);qc.invalidateQueries({queryKey:[...key,"accounts",id]});}});
  const status=useMutation({mutationFn:({userId,active})=>apiClient.patch(base+"/operators/"+id+"/accounts/"+userId,null,{params:{active}}),onSuccess:()=>qc.invalidateQueries({queryKey:[...key,"accounts",id]})});
  return <section className={card}><h2 className="font-semibold">Operator accounts</h2><p className="mb-3 text-sm text-stone-500">Separate login credentials. Admins can review commissions; staff can view attributed orders. Temporary passwords must be replaced at first login.</p>
    <label className="block text-sm">Operator<select className={field} value={id} onChange={e=>{setId(e.target.value);setForm(accountEmpty);create.reset();status.reset();}}><option value="">Select registered operator</option>{operators.map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>
    {id&&<div className="mt-3 grid gap-4 lg:grid-cols-2"><div className="space-y-2">{accounts.isLoading?<p>Loading…</p>:accounts.isError?<p role="alert">Unable to load operator accounts.</p>:(accounts.data||[]).length===0?<p className="text-sm text-stone-500">No accounts yet.</p>:(accounts.data||[]).map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div className="min-w-0"><p className="break-words font-medium">{a.name}</p><p className="text-xs text-stone-500">{a.phone} · {a.role==="OPERATOR_ADMIN"?"Admin":"Staff"} · {a.active?"Active":"Disabled"}</p></div><Button variant="outline" disabled={status.isPending} onClick={()=>status.mutate({userId:a.id,active:!a.active})}>{a.active?"Disable":"Enable"}</Button></div>)}{status.isError&&<p role="alert">{message(status.error)}</p>}</div>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();create.mutate();}}><label className="block text-sm">Name<Input required maxLength={160} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label className="block text-sm">WhatsApp number<Input type="tel" required value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label><label className="block text-sm">Temporary password<Input type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><label className="block text-sm">Role<select className={field} value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="OPERATOR_ADMIN">Operator Admin</option><option value="OPERATOR_STAFF">Operator Staff</option></select></label>{create.isError&&<p role="alert" className="text-sm text-red-700">{message(create.error)}</p>}{create.isSuccess&&<p role="status" className="text-sm text-green-700">Account registered.</p>}<Button disabled={create.isPending} type="submit">Create operator account</Button></form></div>}
  </section>;
}
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const rupee=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n||0));
function CommissionReview(){
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01");
 const [to,setTo]=useState(today);
 const [period,setPeriod]=useState(null);
 const review=useQuery({queryKey:[...key,"commission-review",period],enabled:!!period,queryFn:async()=> (await apiClient.get(base+"/commission-review",{params:period})).data});
 return <section className={card}><h2 className="font-semibold">Revenue and commission review</h2><p className="mb-3 text-sm text-stone-500">Only orders attributed after operating-model configuration. Paid, delivered or completed, non-refunded orders with recorded tax qualify; other orders require reconciliation. Not a final settlement or a complete accounting statement.</p><form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setPeriod({from,to});}}><label className="text-sm">From<Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">To<Input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><Button type="submit">Review revenue</Button></form>{review.isFetching?<p className="mt-3">Loading…</p>:review.isError?<p role="alert" className="mt-3">Unable to load report. Select a valid period of up to 93 days.</p>:period&&<div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(review.data||[]).length===0?<p className="text-sm">No attributed orders in this period.</p>:(review.data||[]).map(r=><article key={r.locationId+":"+r.operatingModel+":"+r.operatorId} className="rounded-lg border p-3"><h3 className="font-semibold">{r.locationName}</h3><p className="text-xs text-stone-500">{r.operatorName||"Self-operated"}</p><p className="mt-2 text-sm">Eligible sales <strong>{rupee(r.eligibleSales)}</strong></p><p className="text-sm">App commission {rupee(r.appCommission)}</p><p className="text-sm">Space commission {rupee(r.spaceCommission)}</p><p className="mt-2 text-xs text-stone-500">{r.eligibleOrders} eligible · {r.excludedOrders} excluded for review</p></article>)}</div>}</section>;
}

function SettlementDrafts({operators,locations}){
 const qc=useQueryClient();
 const [form,setForm]=useState(()=>({operatorId:"",locationId:"",from:today().slice(0,7)+"-01",to:today(),gatewayCharges:"",commissionTax:"",withholding:"",reconciliationReference:""}));
 const [detail,setDetail]=useState(null);
 const drafts=useQuery({queryKey:[...key,"settlement-drafts"],queryFn:async()=> (await apiClient.get(base+"/settlement-drafts")).data});
 const lines=useQuery({queryKey:[...key,"settlement-drafts",detail,"lines"],enabled:!!detail,queryFn:async()=> (await apiClient.get(base+"/settlement-drafts/"+detail+"/lines")).data});
 const create=useMutation({mutationFn:()=>apiClient.post(base+"/settlement-drafts",{...form,operatorId:Number(form.operatorId),locationId:Number(form.locationId)}),onSuccess:r=>{setDetail(r.data.id);setForm(f=>({...f,gatewayCharges:"",commissionTax:"",withholding:"",reconciliationReference:""}));qc.invalidateQueries({queryKey:[...key,"settlement-drafts"]});}});
 const voidDraft=useMutation({mutationFn:id=>apiClient.post(base+"/settlement-drafts/"+id+"/void"),onSuccess:()=>qc.invalidateQueries({queryKey:[...key,"settlement-drafts"]})});
 const change=(name,value)=>setForm(f=>({...f,[name]:value}));
 return <section className={card}><h2 className="font-semibold">Operator settlement drafts</h2><p className="mb-4 text-sm text-stone-500">Freeze eligible orders and agreement rates for finance review. Enter actual reconciled deductions for the included orders only. No funds are transferred; unresolved orders and refunds need separate reconciliation.</p>
 <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e=>{e.preventDefault();if(window.confirm("Create an immutable settlement review draft? This does not initiate a payout."))create.mutate();}}>
 <label className="block text-sm">Operator<select required className={field} value={form.operatorId} onChange={e=>change("operatorId",e.target.value)}><option value="">Choose operator</option>{operators.map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>
 <label className="block text-sm">Food court<select required className={field} value={form.locationId} onChange={e=>change("locationId",e.target.value)}><option value="">Choose food court</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
 <label className="block text-sm">From<Input type="date" required value={form.from} onChange={e=>change("from",e.target.value)}/></label>
 <label className="block text-sm">To<Input type="date" required min={form.from} value={form.to} onChange={e=>change("to",e.target.value)}/></label>
 { [["gatewayCharges","Actual gateway charges incl. tax (₹)"],["commissionTax","Actual tax on commissions (₹)"],["withholding","Applicable withholding (₹)"]].map(([name,label])=><label key={name} className="block text-sm">{label}<Input type="number" min="0" step=".01" required value={form[name]} onChange={e=>change(name,e.target.value)}/></label>)}
 <label className="block text-sm sm:col-span-2">Reconciliation reference<Input required maxLength={200} value={form.reconciliationReference} onChange={e=>change("reconciliationReference",e.target.value)}/></label>
 <div className="sm:col-span-2 lg:col-span-3">{create.isError&&<p role="alert" className="mb-2 text-sm text-red-700">{message(create.error)}</p>}<Button type="submit" disabled={create.isPending}>Create review draft</Button></div></form>
 <div className="mt-5 grid gap-3 sm:grid-cols-2">{drafts.isLoading?<p>Loading drafts…</p>:drafts.isError?<p role="alert">Unable to load settlement drafts.</p>:(drafts.data||[]).length===0?<p className="text-sm text-stone-500">No review drafts yet.</p>:(drafts.data||[]).map(d=><article key={d.id} className="rounded-lg border p-3 space-y-1"><h3 className="font-semibold">{d.locationName} · {d.operatorName}</h3><p className="text-xs text-stone-500">Draft #{d.id} · {d.periodFrom} to {d.periodTo} · {d.voidedAt?"Voided":d.payoutState|| (d.approvedAt?"Approved":"Review draft")}</p><p className="text-sm">Eligible sales {rupee(d.eligibleSales)} · {d.orders} orders</p><p className="text-sm">Customer tax {rupee(d.customerTax)}</p><p className="text-sm">App fee {rupee(d.appCommission)} · Space fee {rupee(d.spaceCommission)}</p><p className="text-sm">Gateway {rupee(d.gatewayCharges)} · Commission tax {rupee(d.commissionTax)} · Withholding {rupee(d.withholding)}</p><p className="font-semibold">{d.approvedAt?"Approved amount":"Review amount"} {rupee(d.approvedAt?d.approvedAmount:d.reviewAmount)}</p><p className="break-words text-xs text-stone-500">Ref: {d.reconciliationReference}</p><div className="flex flex-wrap gap-2 pt-2"><Button variant="outline" onClick={()=>setDetail(d.id)}>Inspect orders</Button>{!d.voidedAt&&!d.approvedAt&&<Button variant="outline" disabled={voidDraft.isPending} onClick={()=>{if(window.confirm("Void this draft and release its orders for a new review?"))voidDraft.mutate(d.id);}}>Void draft</Button>}</div></article>)}</div>
 {voidDraft.isError&&<p role="alert" className="text-sm text-red-700">{message(voidDraft.error)}</p>}
 {detail&&<div className="mt-4 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Draft #{detail} · order reconciliation</h3><Button variant="outline" onClick={()=>setDetail(null)}>Close</Button></div><FinalSettlementControls key={detail} draft={(drafts.data||[]).find(d=>d.id===detail)} />{lines.isLoading?<p>Loading orders…</p>:lines.isError?<p role="alert">Unable to load order lines.</p>:<div className="divide-y">{(lines.data||[]).map(l=><div key={l.orderId} className="py-2 text-sm"><strong>{l.orderNumber||"Order "+l.orderId}</strong><p>Net sales {rupee(l.eligibleSales)} · App {rupee(l.appCommission)} · Space {rupee(l.spaceCommission)} · Revision {l.revisionId}</p>{l.requiresReconciliation&&<p role="alert" className="font-semibold text-red-700">Order changed since snapshot — reconcile before payment.</p>}</div>)}</div>}</div>}
 </section>;
}

const financeBase="/api/admin/operator-finance";
function FinalSettlementControls({draft}){
 const qc=useQueryClient(),id=draft?.id;
 const [ref,setRef]=useState(""),[collection,setCollection]=useState("0"),[confirmed,setConfirmed]=useState(false),[actual,setActual]=useState("");
 const detail=useQuery({queryKey:[...key,"finance",id],enabled:!!id,queryFn:async()=> (await apiClient.get(financeBase+"/drafts/"+id)).data,refetchInterval:15000});
 const action=useMutation({mutationFn:({name,payload})=>apiClient.post(financeBase+"/drafts/"+id+"/"+name,payload),onSuccess:()=>{setRef("");setConfirmed(false);setActual("");qc.invalidateQueries({queryKey:key});}});
 if(!draft)return null;
 const g=detail.data?.gateway,p=detail.data?.payout?.[0],state=p?.state;
 const run=(name,payload)=>action.mutate({name,payload});
 const okRef=ref.trim().length>0;
 return <div className="my-3 space-y-3 rounded-lg border bg-stone-50 p-3">
 <h4 className="font-semibold">Settlement finalization</h4>
 <p className="text-xs text-stone-600">Bank transfers are made externally by finance. Record the actual UTR and bank-statement evidence here; an approval does not send money.</p>
 {detail.isError?<p role="alert">Unable to load finance status.</p>:g&&<div className="grid gap-2 sm:grid-cols-3 text-sm"><div>Matched gateway payments <strong>{g.matchedOrders}/{g.gatewayOrders}</strong></div><div>Verified fee (incl. GST) <strong>{rupee(g.gatewayFees)}</strong></div><div>Wallet / stall orders <strong>{g.otherOrders}</strong></div></div>}
 {!draft.voidedAt&&!draft.approvedAt&&<>
 <Button variant="outline" disabled={action.isPending} onClick={()=>run("reconcile")}>Refresh gateway reconciliation</Button>
 <p className="text-xs text-stone-600">Gateway checks run automatically in bounded batches. Mixed or operator-held collections and non-gateway deductions must be reconciled against records.</p>
 <label className="block text-sm">Operator-held collections / other verified collection deduction (₹)<Input type="number" min="0" step=".01" value={collection} onChange={e=>setCollection(e.target.value)}/></label>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/>I have reconciled actual bank receipts, collection custody, tax, withholding and fees for these orders.</label></>}
 {!draft.voidedAt&&((!draft.approvedAt)||state==="REQUESTED"||state==="RECORDED"||state==="CANCELLED"||!state)&&<label className="block text-sm">{state==="REQUESTED"?"Bank transfer UTR (or cancellation evidence)":state==="RECORDED"?"Bank statement confirmation reference":draft.approvedAt?"Reason / evidence reference":"Finance approval reference"}<Input maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label>}
 {draft.approvedAt&&<div className="text-sm"><strong>Approved amount: {rupee(draft.approvedAmount)}</strong><p>Verified / reconciled gateway charges: {rupee(draft.approvedGatewayCharges)} · Refund deductions: {rupee(draft.refundDeduction)} · Collection deductions: {rupee(draft.collectionAdjustment)}</p><p className="text-xs">Approved by {draft.approvedBy} · {state||"APPROVED"}{p?.bankReference?" · UTR "+p.bankReference:""}</p></div>}
 {!draft.voidedAt&&(state==="REQUESTED"||state==="RECORDED")&&<label className="block text-sm">Actual bank transfer amount (₹)<Input type="number" min="0" step=".01" value={actual} onChange={e=>setActual(e.target.value)}/></label>}
 {!draft.voidedAt&&<div className="flex flex-wrap gap-2">
 {!draft.approvedAt&&<Button disabled={action.isPending||!confirmed||!okRef||!g||Number(g.gatewayOrders)!==Number(g.matchedOrders)||collection===""||Number(collection)<0} onClick={()=>{if(window.confirm("Approve and freeze the reconciled settlement?"))run("approve",{collectionAdjustment:collection,reference:ref,collectionsReconciled:confirmed});}}>Approve settlement</Button>}
 {draft.approvedAt&&!state&&<Button disabled={action.isPending} onClick={()=>{if(window.confirm("Create an external payout request? No funds will be transferred."))run("request-payout");}}>Request payout</Button>}
 {draft.approvedAt&&(!state||state==="CANCELLED")&&<Button variant="outline" disabled={action.isPending||!okRef} onClick={()=>{if(window.confirm("Revoke and void this unpaid settlement?"))run("revoke",{reference:ref});}}>Revoke approval</Button>}
 {state==="REQUESTED"&&<><Button disabled={action.isPending||!okRef||actual===""||Number(actual)!==Number(draft.approvedAmount)} onClick={()=>{if(window.confirm("Record a transfer already executed outside Bro & Bro?"))run("record-payout",{reference:ref,amount:actual});}}>Record actual payout</Button><Button variant="outline" disabled={action.isPending||!okRef} onClick={()=>{if(window.confirm("Confirm no external transfer has occurred and cancel?"))run("cancel-request",{reference:ref});}}>Cancel unexecuted request</Button></>}
 {state==="RECORDED"&&<Button disabled={action.isPending||!okRef||actual===""||Number(actual)!==Number(draft.approvedAmount)} onClick={()=>{if(window.confirm("Confirm bank evidence and credited payout?"))run("confirm-payout",{reference:ref,amount:actual});}}>Confirm payout</Button>}
 </div>}
 {action.isError&&<p role="alert" className="text-sm text-red-700">{message(action.error)}</p>}
 {action.isSuccess&&<p role="status" className="text-sm text-green-700">Action recorded.</p>}
 {(detail.data?.audit||[]).length>0&&<details className="text-xs"><summary className="cursor-pointer font-medium">Audit history</summary>{detail.data.audit.map((a,i)=><p key={i} className="mt-1 break-words">{a.action} · {a.actor} · {a.createdAt} {a.reference||""}</p>)}</details>}
 </div>;
}
function RefundAdjustments(){
 const qc=useQueryClient(),[selected,setSelected]=useState(null),[tax,setTax]=useState(""),[ref,setRef]=useState(""),[funded,setFunded]=useState(false);
 const refunds=useQuery({queryKey:[...key,"refund-adjustments"],queryFn:async()=> (await apiClient.get(financeBase+"/refunds")).data});
 const save=useMutation({mutationFn:()=>apiClient.post(financeBase+"/refunds/"+selected+"/adjust",{taxReversal:tax,reference:ref,platformFundedRefund:funded}),onSuccess:()=>{setSelected(null);setTax("");setRef("");setFunded(false);qc.invalidateQueries({queryKey:key});}});
 return <section className={card}><h2 className="font-semibold">Post-settlement refund adjustments</h2><p className="mb-3 text-sm text-stone-600">Confirmed refunds on paid settlements are detected automatically. Verify the actual tax reversal and funding before recording a credit and recovery. Approved recovery is deducted once from a future eligible settlement for the same operator and location.</p>
 {refunds.isLoading?<p>Loading refunds…</p>:refunds.isError?<p role="alert">Unable to load refunds.</p>:!(refunds.data||[]).length?<p className="text-sm text-stone-500">No confirmed post-settlement refunds.</p>:(refunds.data||[]).map(r=><article key={r.refundId} className="mb-2 rounded-lg border p-3"><strong className="text-sm">{r.operatorName} · {r.locationName}</strong><p className="text-xs text-stone-500">Refund #{r.refundId} · Order #{r.orderId} · Settlement #{r.draftId}</p><p className="text-sm">Refund {rupee(r.refundAmount)} · Original order tax {rupee(r.originalTax)}</p>{r.deduction!==null?<p className="text-sm">Recovery {rupee(r.deduction)} · {r.appliedDraftId?"Applied to #"+r.appliedDraftId:"Carried forward"}</p>:<Button className="mt-2" variant="outline" onClick={()=>{setSelected(r.refundId);setTax("");setRef("");setFunded(false);save.reset();}}>Review refund</Button>}{selected===r.refundId&&<form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();if(window.confirm("Record this verified refund adjustment?"))save.mutate();}}><label className="block text-sm">Actual tax reversal (₹)<Input type="number" min="0" max={r.refundAmount} step=".01" required value={tax} onChange={e=>setTax(e.target.value)}/></label><label className="block text-sm">Credit note / bank evidence reference<Input required maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={funded} onChange={e=>setFunded(e.target.checked)}/>Confirm refund funded by Bro & Bro and recovery is owed by this operator.</label><Button disabled={save.isPending||!funded||!ref.trim()||tax===""}>Record adjustment</Button>{save.isError&&<p role="alert" className="text-sm text-red-700">{message(save.error)}</p>}</form>}</article>)}</section>;
}
