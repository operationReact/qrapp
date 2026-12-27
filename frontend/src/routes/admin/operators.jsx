import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StorefrontIcon, EnvelopeSimpleIcon, MapPinIcon, WalletIcon, PlusIcon, ArrowLeftIcon, CaretRightIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

export const Route = createFileRoute("/admin/operators")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><OperatorsPage /></RoleGuard>,
});
const base = "/api/admin/operating-models";
const key = ["admin", "operating-models"];
const field = "w-full min-w-0 h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm";
const card = "rounded-xl border border-stone-200 bg-white p-3 sm:p-5 min-w-0";
const empty = { legalName: "", contactName: "", contactPhone: "" };
function message(error) {
  const data = error?.response?.data;
  return typeof data === "string" ? data : data?.message || "Unable to save. Refresh and try again.";
}
const tabs=[["operators","Operators",StorefrontIcon],["invitations","Invitations",EnvelopeSimpleIcon],["locations","Locations",MapPinIcon],["finance","Finance",WalletIcon]];
const financeTabs=[["revenue","Revenue & commissions"],["settlements","Settlements"],["refunds","Refund adjustments"]];
function CompactDialog({open,onClose,title,description,children}){
 return <Dialog open={open} onOpenChange={v=>{if(!v)onClose();}}><DialogContent className="max-h-[85dvh] overflow-y-auto gap-4 p-4 sm:max-w-xl sm:p-5" overlayClassName="bg-black/35"><DialogHeader className="pr-8"><DialogTitle className="text-lg font-semibold">{title}</DialogTitle><DialogDescription className="text-xs">{description}</DialogDescription></DialogHeader>{children}</DialogContent></Dialog>;
}
function EmptyState({Icon=StorefrontIcon,title,description,action}){
 return <div className="flex flex-col items-center justify-center gap-2 px-4 py-9 text-center"><div className="grid size-12 place-items-center rounded-full bg-stone-100 text-stone-500"><Icon size={24}/></div><h3 className="text-base font-semibold text-stone-900">{title}</h3><p className="max-w-xs text-sm text-stone-500">{description}</p>{action}</div>;
}
function OperatorsPage() {
  const qc=useQueryClient();
  const operators=useQuery({queryKey:[...key,"operators"],queryFn:async()=> (await apiClient.get(base+"/operators")).data});
  const locations=useQuery({queryKey:[...key,"locations"],queryFn:async()=> (await apiClient.get(base+"/locations")).data});
  const invitations=useQuery({queryKey:[...key,"onboarding"],queryFn:async()=> (await apiClient.get("/api/admin/operator-onboarding")).data});
  const [tab,setTab]=useState("operators"),[financeTab,setFinanceTab]=useState("revenue"),[financeOperator,setFinanceOperator]=useState("");
  const [form,setForm]=useState(empty),[selected,setSelected]=useState(null),[operatorId,setOperatorId]=useState(null);
  const [inviteOpen,setInviteOpen]=useState(false),[registerOpen,setRegisterOpen]=useState(false),[search,setSearch]=useState("");
  const create=useMutation({mutationFn:()=>apiClient.post(base+"/operators",form),onSuccess:()=>{setForm(empty);setRegisterOpen(false);qc.invalidateQueries({queryKey:key});}});
  const rows=locations.data||[], businesses=operators.data||[], apps=invitations.data||[];
  const location=rows.find(l=>String(l.id)===selected), business=businesses.find(o=>String(o.id)===operatorId);
  const assigned=rows.filter(l=>l.active&&l.operatingModel==="OPERATOR_MANAGED");
  const activeOperators=new Set(assigned.map(l=>String(l.operatorId)).filter(x=>x!=="null"&&x!=="undefined")).size;
  const pending=apps.filter(a=>["INVITED","SUBMITTED","CHANGES_REQUIRED","APPROVED"].includes(a.status)).length;
  const visible=businesses.filter(o=>[o.legalName,o.contactName,o.contactPhone].some(x=>String(x||"").toLowerCase().includes(search.trim().toLowerCase())));
  const invite=()=>{setTab("invitations");setInviteOpen(true);};
  const go=(next)=>{setTab(next);setOperatorId(null);setSelected(null);setFinanceOperator("");};
  const openLocation=(id)=>{setTab("locations");setSelected(String(id));};
  const metric=(label,value,Icon)=> <div key={label} className="min-w-0 rounded-xl border border-stone-200 bg-white px-3 py-3 sm:p-4"><div className="flex items-center gap-1.5 text-stone-500"><Icon size={15} className="shrink-0"/><span className="text-[11px] font-medium leading-tight sm:text-xs">{label}</span></div><p className="mt-1.5 text-xl font-semibold tabular-nums text-stone-900 sm:text-2xl">{value}</p></div>;
  return <main className="mx-auto w-full max-w-6xl space-y-3 p-3 text-sm sm:space-y-4 sm:p-6" data-testid="operator-workspace">
    <header className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-lg font-semibold text-stone-900 sm:text-xl">Overview</h1><p className="text-xs text-stone-500">Manage operators across food courts.</p></div><Button size="lg" className="h-10 gap-1.5" onClick={invite}><PlusIcon size={17}/> Invite operator</Button></header>
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {metric("Operators",operators.isSuccess?businesses.length:"—",StorefrontIcon)}
      {metric("Pending invites",invitations.isSuccess?pending:"—",EnvelopeSimpleIcon)}
      {metric("Assigned operators",locations.isSuccess?activeOperators:"—",MapPinIcon)}
    </div>
    <nav aria-label="Operator management sections" className="grid grid-cols-4 gap-1 rounded-xl border border-stone-200 bg-white p-1">
      {tabs.map(([id,label,Icon])=><button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>go(id)} className={"flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium leading-tight transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:py-3 sm:text-sm "+(tab===id?"bg-red-50 text-red-800":"text-stone-600 hover:bg-stone-50")}><Icon size={17} className="shrink-0"/>{label}</button>)}
    </nav>
    {tab==="operators"&&<section className={card}>
      {business?<><div className="mb-3 flex items-center justify-between gap-2"><Button variant="ghost" size="sm" onClick={()=>setOperatorId(null)}><ArrowLeftIcon size={16}/> All operators</Button><span className="text-xs text-stone-500">Operator #{business.id}</span></div><div className="flex items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-red-50 text-red-800"><StorefrontIcon size={22}/></div><div className="min-w-0"><h2 className="break-words text-lg font-semibold">{business.legalName}</h2><p className="break-words text-sm text-stone-500">{[business.contactName,business.contactPhone].filter(Boolean).join(" · ")||"No contact details"}</p></div></div>
      <div className="mt-4 border-t pt-3"><h3 className="mb-2 font-semibold">Assigned food courts &amp; agreements</h3>{rows.filter(l=>String(l.operatorId)===String(business.id)).length?rows.filter(l=>String(l.operatorId)===String(business.id)).map(l=><button type="button" key={l.id} onClick={()=>openLocation(l.id)} className="mb-2 flex w-full items-center gap-2 rounded-lg border p-3 text-left hover:bg-stone-50"><MapPinIcon size={18} className="shrink-0 text-red-800"/><span className="min-w-0 flex-1"><strong className="block break-words">{l.name}</strong><span className="block text-xs text-stone-500">Platform fee {l.platformCommission}% · Revenue share {l.spaceCommission}% · {l.settlementCycle}</span></span><CaretRightIcon size={16}/></button>):<p className="text-sm text-stone-500">No current location assignments.</p>}<Button variant="outline" size="sm" className="mt-2" onClick={()=>go("locations")}>Manage assignments</Button></div>
      <div className="mt-4 border-t pt-3"><OperatorAccounts key={business.id} operators={[business]} selectedId={String(business.id)} /></div>
      <div className="mt-3 border-t pt-3"><Button variant="outline" size="sm" onClick={()=>{go("finance");setFinanceOperator(String(business.id));setFinanceTab("settlements");}}>View settlements</Button></div></>:<>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Operator directory</h2><Button variant="ghost" size="sm" onClick={()=>{setRegisterOpen(true);create.reset();}}>Register manually</Button></div>
      {operators.isError?<p role="alert" className="mt-3 text-sm text-red-700">Unable to load operators. <Button variant="outline" size="sm" onClick={()=>operators.refetch()}>Retry</Button></p>:operators.isLoading?<p role="status" className="py-5 text-sm text-stone-500">Loading operators…</p>:businesses.length===0?<EmptyState title="No operators yet" description="Invite your first food court operator to get started." action={<Button variant="outline" size="sm" onClick={invite}><PlusIcon size={15}/> Invite operator</Button>}/>:<>
      <div className="relative my-3"><MagnifyingGlassIcon size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"/><Input aria-label="Search operators" placeholder="Search operators" className="h-10 pl-9" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <div className="divide-y divide-stone-100">{visible.length===0?<p className="py-5 text-sm text-stone-500">No matching operators.</p>:visible.map(o=>{const count=rows.filter(l=>String(l.operatorId)===String(o.id)).length;return <button key={o.id} type="button" onClick={()=>setOperatorId(String(o.id))} className="flex w-full items-center gap-3 py-3 text-left hover:bg-stone-50"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600"><StorefrontIcon size={20}/></span><span className="min-w-0 flex-1"><strong className="block break-words">{o.legalName}</strong><span className="block break-words text-xs text-stone-500">{[o.contactName,o.contactPhone].filter(Boolean).join(" · ")||"No contact details"}</span><span className="text-xs text-stone-500">{count} {count===1?"location":"locations"}</span></span><CaretRightIcon size={17} className="shrink-0 text-stone-400"/></button>})}</div></>}
      </>}
    </section>}
    <div hidden={tab!=="invitations"}><OperatorOnboarding locations={rows} open={inviteOpen} onClose={()=>setInviteOpen(false)} /></div>
    {tab==="locations"&&<section className={card}>
      <h2 className="font-semibold">Food court assignments</h2><p className="mt-1 text-xs text-stone-500">Choose a location to manage its operating model.</p>
      {locations.isError?<p role="alert" className="py-3 text-sm text-red-700">Unable to load food courts. <Button variant="outline" size="sm" onClick={()=>locations.refetch()}>Retry</Button></p>:locations.isLoading?<p className="py-4">Loading food courts…</p>:rows.length===0?<EmptyState Icon={MapPinIcon} title="No food courts" description="Create a food court before assigning an operator."/>:<div className="mt-3 grid gap-2 sm:grid-cols-2">{rows.map(l=><button key={l.id} type="button" onClick={()=>setSelected(String(l.id))} className="flex min-w-0 items-center gap-3 rounded-lg border border-stone-200 p-3 text-left hover:bg-stone-50"><MapPinIcon size={20} className="shrink-0 text-red-800"/><span className="min-w-0 flex-1"><strong className="block break-words">{l.name}</strong><span className="block text-xs text-stone-500">{l.operatingModel==="SELF_OPERATED"?"Self-operated":l.operatingModel==="OPERATOR_MANAGED"?"Vendor operated":"Not configured"}{!l.active?" · Inactive":""}</span>{l.operatorName&&<span className="block break-words text-xs text-stone-500">{l.operatorName}</span>}</span><CaretRightIcon size={16} className="shrink-0"/></button>)}</div>}
    </section>}
    {tab==="locations"&&<PricingRates/>}
    {tab==="finance"&&<section className="space-y-3">
      <nav aria-label="Finance sections" className="grid grid-cols-3 gap-1 rounded-xl border border-stone-200 bg-white p-1">{financeTabs.map(([id,label])=><button key={id} type="button" aria-current={financeTab===id?"page":undefined} onClick={()=>setFinanceTab(id)} className={"rounded-lg px-1 py-2.5 text-xs font-medium leading-tight sm:text-sm "+(financeTab===id?"bg-red-50 text-red-800":"text-stone-600 hover:bg-stone-50")}>{label}</button>)}</nav>
      {financeTab==="revenue"&&<CommissionReview />}
      {financeTab==="settlements"&&<SettlementDrafts key={financeOperator} operators={businesses} locations={rows} selectedOperator={financeOperator} onClearFilter={()=>setFinanceOperator("")}/>}
      {financeTab==="refunds"&&<RefundAdjustments />}
    </section>}
    <CompactDialog open={registerOpen} onClose={()=>setRegisterOpen(false)} title="Register operator" description="Manual registration is for an existing, verified business.">
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <label className="block text-sm">Legal business name<Input required maxLength={200} value={form.legalName} onChange={e=>setForm({...form,legalName:e.target.value})}/></label>
        <label className="block text-sm">Contact name<Input maxLength={160} value={form.contactName} onChange={e=>setForm({...form,contactName:e.target.value})}/></label>
        <label className="block text-sm">Contact phone<Input type="tel" maxLength={40} value={form.contactPhone} onChange={e=>setForm({...form,contactPhone:e.target.value})}/></label>
        {create.isError&&<p role="alert" className="text-sm text-red-700">{message(create.error)}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={()=>setRegisterOpen(false)}>Cancel</Button><Button type="submit" disabled={!form.legalName.trim()||create.isPending||operators.isError}>Register operator</Button></div>
      </form>
    </CompactDialog>
    <CompactDialog open={Boolean(location)} onClose={()=>setSelected(null)} title={location?.name||"Food court"} description="Configure the operating model and commercial terms.">
      {location&&<ModelForm key={location.id+":"+location.revisionId} location={location} operators={businesses} onSaved={()=>{qc.invalidateQueries({queryKey:key});qc.invalidateQueries({queryKey:["item-pricing"]});setSelected(null);}}/>}
    </CompactDialog>
  </main>;
}
function ModelForm({location,operators,onSaved}) {
  const [model,setModel]=useState(location.operatingModel||"");
  const [operatorId,setOperatorId]=useState(location.operatorId?String(location.operatorId):"");
  // A new vendor location starts from the standard 7% + 10%; a saved one keeps its own agreed rates.
  const [app,setApp]=useState(location.operatingModel==="OPERATOR_MANAGED"?String(location.platformCommission):"7");
  const [space,setSpace]=useState(location.operatingModel==="OPERATOR_MANAGED"?String(location.spaceCommission):"10");
  const [cycle,setCycle]=useState(location.settlementCycle||"");
  const external=model==="OPERATOR_MANAGED";
  const total=Number(app)+Number(space);
  const valid=model==="SELF_OPERATED"||(external&&operatorId&&app!==""&&space!==""&&Number(app)>=0&&Number(space)>=0&&total<=100&&cycle);
  const save=useMutation({mutationFn:()=>apiClient.put(base+"/locations/"+location.id,{operatingModel:model,operatorId:external?Number(operatorId):null,platformCommission:external?app:0,spaceCommission:external?space:0,settlementCycle:external?cycle:null,expectedRevisionId:location.revisionId??null}),onSuccess:onSaved});
  return <form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();if(valid)save.mutate();}}>
    <label className="block text-sm">Operating model<select required className={field} value={model} onChange={e=>setModel(e.target.value)}><option value="">Select operating model</option><option value="SELF_OPERATED">Self-operated by Bro & Bro</option><option value="OPERATOR_MANAGED">Vendor operated</option></select></label>
    {external&&<><label className="block text-sm">Food Court Operator<select required className={field} value={operatorId} onChange={e=>setOperatorId(e.target.value)}><option value="">Select registered operator</option>{operators.map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm">Platform fee (%)<Input type="number" min="0" max="100" step=".01" required value={app} onChange={e=>setApp(e.target.value)}/></label><label className="block text-sm">Revenue share (%)<Input type="number" min="0" max="100" step=".01" required value={space} onChange={e=>setSpace(e.target.value)}/></label></div>
      <label className="block text-sm">Settlement cycle<select required className={field} value={cycle} onChange={e=>setCycle(e.target.value)}><option value="">Select cycle</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
      <p className="rounded-lg bg-stone-100 p-3 text-sm">Bro &amp; Bro earns <strong>{total.toFixed(2)}%</strong> of sales before GST, not of profit.</p></>}
    {model==="SELF_OPERATED"&&<p className="rounded-lg bg-stone-100 p-3 text-sm">Bro & Bro operates this location directly. No platform fee or revenue share is taken; Bro & Bro keeps the profit.</p>}
    {external&&<p className="rounded-lg bg-stone-100 p-3 text-sm">{location.mrpSeller&&String(location.operatorId)===operatorId?<>MRP products: {location.mrpSeller==="OPERATOR"?<>the operator buys them, and Bro &amp; Bro’s share is <strong>{Number(location.mrpCommission)}%</strong>.</>:<>Bro &amp; Bro buys them, and the operator’s fee is <strong>{Number(location.mrpCommission)}%</strong>.</>}</>:"MRP products use these food rates until their own share is set."} <Link to="/admin/mrp-gst" className="font-semibold underline">MRP GST &amp; Share</Link></p>}
    <p className="text-xs text-stone-500">Configuration only. Saving does not change existing orders, tax treatment, access rights or trigger settlements.</p>
    {save.isError&&<p role="alert" className="text-sm text-red-700">{message(save.error)} <span className="block text-xs">Close and reopen this location to refresh its current configuration.</span></p>}
    <Button type="submit" disabled={!valid||save.isPending}>Save operating model</Button>
  </form>;
}

const rateFields=[["gatewayFee","Payment gateway fee (%)","Of the amount a customer pays online",20],["gatewayTax","GST on gateway fee (%)","Of the gateway fee only",100],["commissionTax","GST on platform fee and revenue share (%)","0 if you do not charge it",100]];
function PricingRates(){
  const qc=useQueryClient();
  const rates=useQuery({queryKey:[...key,"pricing-rates"],queryFn:async()=> (await apiClient.get("/api/admin/item-pricing/rates")).data});
  const [edits,setEdits]=useState({});
  const value=k=>edits[k]??String(rates.data?.[k]??"");
  const valid=rateFields.every(([k,,,max])=>value(k)!==""&&Number(value(k))>=0&&Number(value(k))<=max);
  const save=useMutation({mutationFn:()=>apiClient.put("/api/admin/item-pricing/rates",Object.fromEntries(rateFields.map(([k])=>[k,Number(value(k))]))),onSuccess:r=>{qc.setQueryData([...key,"pricing-rates"],r.data);setEdits({});qc.invalidateQueries({queryKey:["item-pricing"]});qc.invalidateQueries({queryKey:["item-pricing-earnings"]});}});
  return <section className={card}><h2 className="font-semibold">Charges at every location</h2><p className="mt-1 text-xs text-stone-500">Used to work out menu prices and profit. Changing them does not change prices already on the menu.</p>
    {rates.isError?<p role="alert" className="py-3 text-sm text-red-700">Unable to load charges. <Button variant="outline" size="sm" onClick={()=>rates.refetch()}>Retry</Button></p>:rates.isPending?<p className="py-3">Loading charges…</p>:<form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();if(valid)save.mutate();}}>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">{rateFields.map(([k,label,hint,max])=><label key={k} className="block text-sm">{label}<Input type="number" min="0" max={max} step=".01" required value={value(k)} onChange={e=>setEdits(s=>({...s,[k]:e.target.value}))}/><span className="text-xs text-stone-500">{hint}</span></label>)}</div>
      {save.isError&&<p role="alert" className="text-sm text-red-700">{message(save.error)}</p>}
      <Button type="submit" disabled={!valid||save.isPending||!Object.keys(edits).length}>{save.isPending?"Saving…":save.isSuccess&&!Object.keys(edits).length?"Saved":"Save charges"}</Button></form>}
  </section>;
}

const accountEmpty = {name:"",phone:"",password:"",role:"OPERATOR_ADMIN"};
function OperatorAccounts({operators,selectedId=""}) {
  const qc=useQueryClient();
  const [id,setId]=useState(selectedId);
  const [accountOpen,setAccountOpen]=useState(false);
  const [form,setForm]=useState(accountEmpty);
  const accounts=useQuery({queryKey:[...key,"accounts",id],enabled:!!id,queryFn:async()=> (await apiClient.get(base+"/operators/"+id+"/accounts")).data});
  const create=useMutation({mutationFn:()=>apiClient.post(base+"/operators/"+id+"/accounts",form),onSuccess:()=>{setForm(accountEmpty);setAccountOpen(false);qc.invalidateQueries({queryKey:[...key,"accounts",id]});}});
  const status=useMutation({mutationFn:({userId,active})=>apiClient.patch(base+"/operators/"+id+"/accounts/"+userId,null,{params:{active}}),onSuccess:()=>qc.invalidateQueries({queryKey:[...key,"accounts",id]})});
  return <section><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Operator accounts</h2>{id&&<Button size="sm" variant="outline" onClick={()=>{setAccountOpen(true);create.reset();}}><PlusIcon size={15}/> Add account</Button>}</div><p className="mb-3 mt-1 text-xs text-stone-500">Manage admin and staff access.</p>
    {!selectedId&&<label className="block text-sm">Operator<select className={field} value={id} onChange={e=>{setId(e.target.value);setForm(accountEmpty);create.reset();status.reset();}}><option value="">Select registered operator</option>{operators.map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>}
    {id&&<div className="mt-3 space-y-2"><div className="space-y-2">{accounts.isLoading?<p>Loading…</p>:accounts.isError?<p role="alert">Unable to load operator accounts.</p>:(accounts.data||[]).length===0?<p className="text-sm text-stone-500">No accounts yet.</p>:(accounts.data||[]).map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div className="min-w-0"><p className="break-words font-medium">{a.name}</p><p className="text-xs text-stone-500">{a.phone} · {a.role==="ADMIN"?"Location Admin":a.role==="OPERATOR_ADMIN"?"Legacy Operator Admin":"Staff"} · {a.active?"Active":"Disabled"}</p></div><Button variant="outline" disabled={status.isPending} onClick={()=>status.mutate({userId:a.id,active:!a.active})}>{a.active?"Disable":"Enable"}</Button></div>)}{status.isError&&<p role="alert">{message(status.error)}</p>}</div>
    <CompactDialog open={accountOpen} onClose={()=>{setAccountOpen(false);setForm(accountEmpty);}} title="Add operator account" description="Temporary passwords must be changed at first sign-in."><form className="space-y-3" onSubmit={e=>{e.preventDefault();create.mutate();}}><label className="block text-sm">Name<Input required maxLength={160} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label className="block text-sm">WhatsApp number<Input type="tel" required value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label><label className="block text-sm">Temporary password<Input type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><label className="block text-sm">Role<select className={field} value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="OPERATOR_ADMIN">Operator Admin</option><option value="OPERATOR_STAFF">Operator Staff</option></select></label>{create.isError&&<p role="alert" className="text-sm text-red-700">{message(create.error)}</p>}{create.isSuccess&&<p role="status" className="text-sm text-green-700">Account registered.</p>}<Button disabled={create.isPending} type="submit">Create operator account</Button></form></CompactDialog></div>}
  </section>;
}
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const rupee=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n||0));
function CommissionReview(){
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01");
 const [to,setTo]=useState(today);
 const [period,setPeriod]=useState(null);
 const review=useQuery({queryKey:[...key,"commission-review",period],enabled:!!period,queryFn:async()=> (await apiClient.get(base+"/commission-review",{params:period})).data});
 return <section className={card}><h2 className="font-semibold">Revenue and commission review</h2><p className="mb-3 mt-1 text-xs text-stone-500">Review eligible revenue and commission amounts.</p><details className="mb-3 text-xs text-stone-500"><summary className="cursor-pointer">Eligibility and reconciliation rules</summary><p className="mt-1">Only orders attributed after operating-model configuration qualify: paid, delivered or completed, non-refunded orders with recorded tax. Other orders require reconciliation. Not a final settlement or complete accounting statement.</p></details><form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setPeriod({from,to});}}><label className="text-sm">From<Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">To<Input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><Button type="submit">Review revenue</Button></form>{review.isFetching?<p className="mt-3">Loading…</p>:review.isError?<p role="alert" className="mt-3">Unable to load report. Select a valid period of up to 93 days.</p>:period&&<div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(review.data||[]).length===0?<p className="text-sm">No attributed orders in this period.</p>:(review.data||[]).map(r=><article key={r.locationId+":"+r.operatingModel+":"+r.operatorId} className="rounded-lg border p-3"><h3 className="font-semibold">{r.locationName}</h3><p className="text-xs text-stone-500">{r.operatorName||"Self-operated"}</p><p className="mt-2 text-sm">Eligible sales <strong>{rupee(r.eligibleSales)}</strong></p>{Number(r.mrpSales)>0&&<p className="text-sm">Of which MRP products {rupee(r.mrpSales)}</p>}<p className="text-sm">App commission {rupee(r.appCommission)}</p><p className="text-sm">Space commission {rupee(r.spaceCommission)}</p>{Number(r.mrpShare)>0&&<p className="text-sm">Our share on MRP {rupee(r.mrpShare)}</p>}{Number(r.mrpHandling)>0&&<p className="text-sm">Their fee on our MRP stock {rupee(r.mrpHandling)}</p>}<p className="mt-2 text-xs text-stone-500">{r.eligibleOrders} eligible · {r.excludedOrders} excluded for review</p></article>)}</div>}</section>;
}

function SettlementDrafts({operators,locations,selectedOperator="",onClearFilter}){
 const qc=useQueryClient();
 const [form,setForm]=useState(()=>({operatorId:selectedOperator,locationId:"",from:today().slice(0,7)+"-01",to:today(),gatewayCharges:"",commissionTax:"",withholding:"",reconciliationReference:""}));
 const [detail,setDetail]=useState(null);
 const [draftOpen,setDraftOpen]=useState(false);
 const drafts=useQuery({queryKey:[...key,"settlement-drafts"],queryFn:async()=> (await apiClient.get(base+"/settlement-drafts")).data});
 const lines=useQuery({queryKey:[...key,"settlement-drafts",detail,"lines"],enabled:!!detail,queryFn:async()=> (await apiClient.get(base+"/settlement-drafts/"+detail+"/lines")).data});
 const create=useMutation({mutationFn:()=>apiClient.post(base+"/settlement-drafts",{...form,gatewayCharges:deduction("gatewayCharges"),commissionTax:deduction("commissionTax"),withholding:deduction("withholding"),operatorId:Number(form.operatorId),locationId:Number(form.locationId)}),onSuccess:r=>{setDraftOpen(false);setDetail(r.data.id);setForm(f=>({...f,gatewayCharges:"",commissionTax:"",withholding:"",reconciliationReference:""}));qc.invalidateQueries({queryKey:[...key,"settlement-drafts"]});}});
 const voidDraft=useMutation({mutationFn:id=>apiClient.post(base+"/settlement-drafts/"+id+"/void"),onSuccess:()=>qc.invalidateQueries({queryKey:[...key,"settlement-drafts"]})});
 const change=(name,value)=>setForm(f=>({...f,[name]:value}));
 const period={operatorId:form.operatorId,locationId:form.locationId,from:form.from,to:form.to},complete=Boolean(form.operatorId&&form.locationId&&form.from&&form.to&&form.to>=form.from);
 const preview=useQuery({queryKey:[...key,"settlement-preview",period],enabled:draftOpen&&complete,queryFn:async()=> (await apiClient.get(base+"/settlement-preview",{params:period})).data});
 const suggested=preview.data,deduction=name=>form[name]!==""?form[name]:suggested?String(suggested[name]):"";
 const visibleDrafts=(drafts.data||[]).filter(d=>!selectedOperator||String(d.operatorId)===selectedOperator);
 return <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Settlements</h2>{operators.length>0&&<Button size="sm" onClick={()=>{setDraftOpen(true);create.reset();}}><PlusIcon size={15}/> New draft</Button>}</div><p className="mt-1 text-xs text-stone-500">Review, approve and track operator payouts.</p>{selectedOperator&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span>{operators.find(o=>String(o.id)===selectedOperator)?.legalName||"Selected operator"}</span><Button variant="ghost" size="sm" onClick={onClearFilter}>Show all operators</Button></div>}
 <CompactDialog open={draftOpen} onClose={()=>setDraftOpen(false)} title="Create settlement draft" description="The deductions are worked out for you. Check them against your records. No funds are transferred."><form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();if(window.confirm("Create an immutable settlement review draft? This does not initiate a payout."))create.mutate();}}>
 <label className="block text-sm">Operator<select required className={field} value={form.operatorId} onChange={e=>change("operatorId",e.target.value)}><option value="">Choose operator</option>{operators.filter(o=>!selectedOperator||String(o.id)===selectedOperator).map(o=><option key={o.id} value={o.id}>{o.legalName}</option>)}</select></label>
 <label className="block text-sm">Food court<select required className={field} value={form.locationId} onChange={e=>change("locationId",e.target.value)}><option value="">Choose food court</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
 <label className="block text-sm">From<Input type="date" required value={form.from} onChange={e=>change("from",e.target.value)}/></label>
 <label className="block text-sm">To<Input type="date" required min={form.from} value={form.to} onChange={e=>change("to",e.target.value)}/></label>
 { [["gatewayCharges","Payment company fee with GST (₹)"],["commissionTax","GST on our fees and share (₹)"],["withholding","TCS on their MRP sales (₹)"]].map(([name,label])=><label key={name} className="block text-sm">{label}<Input type="number" min="0" step=".01" required value={deduction(name)} onChange={e=>change(name,e.target.value)}/></label>)}
 {complete&&<SettlementPreview query={preview} deduction={deduction}/>}
 <label className="block text-sm sm:col-span-2">Reconciliation reference<Input required maxLength={200} value={form.reconciliationReference} onChange={e=>change("reconciliationReference",e.target.value)}/></label>
 <div className="sm:col-span-2">{create.isError&&<p role="alert" className="mb-2 text-sm text-red-700">{message(create.error)}</p>}<Button type="submit" disabled={create.isPending}>Create review draft</Button></div></form></CompactDialog>
 <div className="mt-3 grid gap-3 sm:grid-cols-2">{drafts.isLoading?<p>Loading drafts…</p>:drafts.isError?<p role="alert">Unable to load settlement drafts.</p>:visibleDrafts.length===0?<div className="sm:col-span-2"><EmptyState Icon={WalletIcon} title="No settlement drafts" description={operators.length?"Create a draft when eligible orders are ready for review.":"Register an operator before creating settlements."}/></div> :visibleDrafts.map(d=><article key={d.id} className="rounded-lg border p-3 space-y-1"><h3 className="font-semibold">{d.locationName} · {d.operatorName}</h3><p className="text-xs text-stone-500">Draft #{d.id} · {d.periodFrom} to {d.periodTo} · {d.voidedAt?"Voided":d.payoutState|| (d.approvedAt?"Approved":"Review draft")}</p><p className="text-sm">Eligible sales {rupee(d.eligibleSales)} · {d.orders} orders</p><p className="text-sm">Customer tax {rupee(d.customerTax)}</p><p className="text-sm">App fee {rupee(d.appCommission)} · Space fee {rupee(d.spaceCommission)}</p>{Number(d.mrpSales)>0&&<p className="text-sm">MRP sales {rupee(d.mrpSales)} + GST passed on {rupee(d.mrpTax)} · Our share {rupee(d.mrpShare)}</p>}{Number(d.companyMrpSales)>0&&<p className="text-sm">Our own MRP stock {rupee(d.companyMrpSales)}, not theirs · Their fee {rupee(d.mrpHandling)}</p>}<p className="text-sm">Gateway {rupee(d.gatewayCharges)} · Commission tax {rupee(d.commissionTax)} · Withholding {rupee(d.withholding)}</p><p className="font-semibold">{d.approvedAt?"Approved amount":"Review amount"} {rupee(d.approvedAt?d.approvedAmount:d.reviewAmount)}</p><p className="break-words text-xs text-stone-500">Ref: {d.reconciliationReference}</p><div className="flex flex-wrap gap-2 pt-2"><Button variant="outline" onClick={()=>setDetail(d.id)}>Inspect orders</Button>{!d.voidedAt&&!d.approvedAt&&<Button variant="outline" disabled={voidDraft.isPending} onClick={()=>{if(window.confirm("Void this draft and release its orders for a new review?"))voidDraft.mutate(d.id);}}>Void draft</Button>}</div></article>)}</div>
 {voidDraft.isError&&<p role="alert" className="text-sm text-red-700">{message(voidDraft.error)}</p>}
 {detail&&<div className="mt-4 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Draft #{detail} · order reconciliation</h3><Button variant="outline" onClick={()=>setDetail(null)}>Close</Button></div><FinalSettlementControls key={detail} draft={(drafts.data||[]).find(d=>d.id===detail)} />{lines.isLoading?<p>Loading orders…</p>:lines.isError?<p role="alert">Unable to load order lines.</p>:<div className="divide-y">{(lines.data||[]).map(l=><div key={l.orderId} className="py-2 text-sm"><strong>{l.orderNumber||"Order "+l.orderId}</strong><p>Net sales {rupee(l.eligibleSales)} · App {rupee(l.appCommission)} · Space {rupee(l.spaceCommission)} · Revision {l.revisionId}</p>{l.mrpSeller&&Number(l.mrpSales)>0&&<p>{l.mrpSeller==="OPERATOR"?<>MRP {rupee(l.mrpSales)} + GST {rupee(l.mrpTax)} · Our share {rupee(l.mrpShare)}</>:<>Our MRP stock {rupee(l.mrpSales)} · Their fee {rupee(l.mrpHandling)}</>} · Due to operator {rupee(l.operatorDue)}</p>}{l.requiresReconciliation&&<p role="alert" className="font-semibold text-red-700">Order changed since snapshot — reconcile before payment.</p>}</div>)}</div>}</div>}
 </section>;
}

/** Every line of the coming settlement and where it comes from, so finance checks figures instead of typing them. */
function SettlementPreview({query,deduction}){
 if(query.isPending)return <p role="status" className="text-sm sm:col-span-2">Working out this settlement…</p>;
 if(query.isError)return <p role="alert" className="text-sm text-red-700 sm:col-span-2">This settlement couldn’t be worked out. Choose a period of up to 93 days, or type the deductions yourself.</p>;
 const p=query.data,n=k=>Number(p[k]||0);
 if(!Number(p.orders))return <p className="rounded-lg bg-amber-50 p-3 text-sm sm:col-span-2">No finished orders are waiting to be settled for this operator, food court and period.</p>;
 const less=["commissionTax","withholding","gatewayCharges"].reduce((sum,k)=>sum+Number(deduction(k)||0),0);
 const rows=[["Customers paid",`${p.orders} orders`,n("collected")],["GST on food","Bro & Bro pays this to the government",-n("foodTax")],n("companyMrpCollected")&&["Our own MRP stock sold there","Stays with Bro & Bro",-n("companyMrpCollected")],
  ["Platform fee",`On food sales of ${rupee(p.foodSales)}`,-n("appCommission")],["Revenue share",`On food sales of ${rupee(p.foodSales)}`,-n("spaceCommission")],n("mrpShare")&&["Our share on MRP",`On their MRP sales of ${rupee(p.mrpSales)}, without GST`,-n("mrpShare")],n("mrpHandling")&&["Their fee for selling our MRP stock","",n("mrpHandling")],
  ["GST on our fees and share",`${Number(p.commissionTaxRate)}%`,-Number(deduction("commissionTax")||0)],Number(deduction("withholding")||0)&&["TCS",`${Number(p.tcsRate)}% of ${rupee(p.mrpSales)}`,-Number(deduction("withholding"))],["Payment company fee",Number(p.gatewayEstimatedOrders)?`Estimated for ${p.gatewayEstimatedOrders} orders until the payment company confirms`:"",-Number(deduction("gatewayCharges")||0)]].filter(Boolean);
 return <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 sm:col-span-2" data-testid="settlement-preview"><h3 className="text-sm font-semibold">How it’s worked out</h3><dl className="mt-1 divide-y divide-stone-200 text-sm">{rows.map(([name,how,value])=><div key={name} className="flex justify-between gap-3 py-1.5"><dt className="min-w-0">{name}{how&&<span className="block text-xs text-stone-500">{how}</span>}</dt><dd className="shrink-0 font-medium tabular-nums">{value<0?"− ":""}{rupee(Math.abs(value))}</dd></div>)}<div className="flex justify-between gap-3 pt-2 text-base font-bold"><dt>You pay the operator</dt><dd className="tabular-nums">{rupee(n("operatorDue")-less)}</dd></div></dl>{n("mrpTax")>0&&<p className="mt-2 text-xs text-stone-600">Includes {rupee(p.mrpTax)} GST on their own MRP products, which they pay to the government.</p>}</div>;
}

const financeBase="/api/admin/operator-finance";
function FinalSettlementControls({draft}){
 const qc=useQueryClient(),id=draft?.id;
 const [ref,setRef]=useState(""),[collection,setCollection]=useState("0"),[confirmed,setConfirmed]=useState(false),[actual,setActual]=useState("");
 const detail=useQuery({queryKey:[...key,"finance",id],enabled:!!id,queryFn:async()=> (await apiClient.get(financeBase+"/drafts/"+id)).data,refetchInterval:15000});
 const action=useMutation({mutationFn:({name,payload})=>apiClient.post(financeBase+"/drafts/"+id+"/"+name,payload),onSuccess:()=>{setRef("");setConfirmed(false);setActual("");qc.invalidateQueries({queryKey:key});}});
 if(!draft)return null;
 const g=detail.data?.gateway,p=detail.data?.payout?.[0],state=p?.state,beneficiary=detail.data?.beneficiary?.[0];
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
 {draft.approvedAt&&<div className="rounded-lg border p-3 text-sm"><strong>Payout beneficiary</strong>{beneficiary?<><p>{beneficiary.accountHolder} · {beneficiary.bankName} · •••• {beneficiary.bankLast4} · {beneficiary.ifsc}</p><p>{beneficiary.verifiedAt?"Verified by Super Admin":"Verification required"}</p>{beneficiary.verifiedAt&&<BankDetailsReveal id={beneficiary.onboardingId}/>}</>:<p>Bank account missing. Add and verify it in operator onboarding before requesting a payout.</p>}</div>}
 {draft.approvedAt&&!state&&<Button disabled={action.isPending||!beneficiary?.verifiedAt} onClick={()=>{if(window.confirm("Create an external payout request? No funds will be transferred."))run("request-payout");}}>Request payout</Button>}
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
 return <section className={card}><h2 className="font-semibold">Post-settlement refund adjustments</h2><p className="mb-3 mt-1 text-xs text-stone-500">Review refunds against confirmed payouts.</p><details className="mb-3 text-xs text-stone-500"><summary className="cursor-pointer">How recovery works</summary><p className="mt-1">Verify tax reversal and refund funding before recording a credit. Approved recovery is deducted once from a future eligible settlement for the same operator and location.</p></details>
 {refunds.isLoading?<p>Loading refunds…</p>:refunds.isError?<p role="alert">Unable to load refunds.</p>:!(refunds.data||[]).length?<EmptyState Icon={WalletIcon} title="No refund adjustments" description="Confirmed post-settlement refunds will appear here."/>:(refunds.data||[]).map(r=><article key={r.refundId} className="mb-2 rounded-lg border p-3"><strong className="text-sm">{r.operatorName} · {r.locationName}</strong><p className="text-xs text-stone-500">Refund #{r.refundId} · Order #{r.orderId} · Settlement #{r.draftId}</p><p className="text-sm">Refund {rupee(r.refundAmount)} · Original order tax {rupee(r.originalTax)}</p>{r.deduction!==null?<p className="text-sm">Recovery {rupee(r.deduction)} · {r.appliedDraftId?"Applied to #"+r.appliedDraftId:"Carried forward"}</p>:<Button className="mt-2" variant="outline" onClick={()=>{setSelected(r.refundId);setTax("");setRef("");setFunded(false);save.reset();}}>Review refund</Button>}{selected===r.refundId&&<form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();if(window.confirm("Record this verified refund adjustment?"))save.mutate();}}><label className="block text-sm">Actual tax reversal (₹)<Input type="number" min="0" max={r.refundAmount} step=".01" required value={tax} onChange={e=>setTax(e.target.value)}/></label><label className="block text-sm">Credit note / bank evidence reference<Input required maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={funded} onChange={e=>setFunded(e.target.checked)}/>Confirm refund funded by Bro & Bro and recovery is owed by this operator.</label><Button disabled={save.isPending||!funded||!ref.trim()||tax===""}>Record adjustment</Button>{save.isError&&<p role="alert" className="text-sm text-red-700">{message(save.error)}</p>}</form>}</article>)}</section>;
}

const onboardingBase="/api/admin/operator-onboarding";
const inviteEmpty={locationId:"",businessName:"",contactName:"",email:"",phone:"",validityDays:"7"};
const reviewEmpty={platformCommission:"",spaceCommission:"",settlementCycle:"",agreementReference:"",verified:false,note:""};
const statusLabel={INVITED:"Invited",SUBMITTED:"Awaiting review",CHANGES_REQUIRED:"Changes requested",APPROVED:"Activation pending",ACTIVE:"Active",REVOKED:"Revoked"};
function OperatorOnboarding({locations,open,onClose}){
 const qc=useQueryClient();
 const [invite,setInvite]=useState(inviteEmpty),[review,setReview]=useState(reviewEmpty),[selected,setSelected]=useState(null),[shared,setShared]=useState(null),[copied,setCopied]=useState(false);
 const apps=useQuery({queryKey:[...key,"onboarding"],queryFn:async()=> (await apiClient.get(onboardingBase)).data});
 const selectedApp=(apps.data||[]).find(a=>a.id===selected);
 const share=(data,a,activation=false)=>{
  const mode=activation||data.activation?"activate":"apply";
  const link="https://broandbro.in/operator-onboarding#mode="+mode+"&token="+encodeURIComponent(data.token);
  setShared({id:data.id,token:data.token,link,email:a.email,phone:a.phone,activation:mode==="activate",contactName:a.contactName});setCopied(false);emailDelivery.reset();
 };
 const emailDelivery=useMutation({mutationFn:({id,token})=>apiClient.post(onboardingBase+"/"+id+"/email",{token}),onSuccess:()=>qc.invalidateQueries({queryKey:key}),onError:()=>qc.invalidateQueries({queryKey:key})});
 const create=useMutation({mutationFn:()=>apiClient.post(onboardingBase,{...invite,locationId:Number(invite.locationId),validityDays:Number(invite.validityDays)}),onSuccess:r=>{share(r.data,invite);setInvite(inviteEmpty);onClose();qc.invalidateQueries({queryKey:key});}});
 const action=useMutation({mutationFn:({id,kind,payload})=>apiClient.post(onboardingBase+"/"+id+"/"+kind,payload),onSuccess:(r,v)=>{const a=(apps.data||[]).find(x=>x.id===v.id);if(r.data.token&&a)share(r.data,a,v.kind==="approve");setSelected(null);setReview(reviewEmpty);qc.invalidateQueries({queryKey:key});}});
 const update=(k,v)=>setInvite(s=>({...s,[k]:v}));
 const rev=(k,v)=>setReview(s=>({...s,[k]:v}));
 const available=locations.filter(l=>l.active&&l.operatingModel!=="OPERATOR_MANAGED");
 const run=(a,kind,payload)=>action.mutate({id:a.id,kind,payload});
 const copy=async()=>{try{await navigator.clipboard.writeText(shared.link);setCopied(true);}catch{setCopied(false);}};
 const inviteText=shared?(shared.activation?"Your Bro & Bro operator application is approved. Set your own password using this private, single-use link: ":"Complete your Bro & Bro Food Court Operator application using this private invitation link: ")+shared.link:"";
 return <section className={card} aria-label="Operator onboarding">
 <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Invitations &amp; applications</h2><p className="text-sm text-stone-500">Track invitations, applications and activations.</p></div><Button variant="outline" onClick={()=>apps.refetch()}>Refresh</Button></div>
 <CompactDialog open={open} onClose={onClose} title="Invite operator" description="Send a secure registration link to a business."><form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();create.mutate();}}>
 
 <label className="block text-sm">Food court<select required className={field} value={invite.locationId} onChange={e=>update("locationId",e.target.value)}><option value="">Select an available food court</option>{available.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
 <label className="block text-sm">Business name<Input required maxLength={200} value={invite.businessName} onChange={e=>update("businessName",e.target.value)}/></label>
 <label className="block text-sm">Contact person<Input required maxLength={160} value={invite.contactName} onChange={e=>update("contactName",e.target.value)}/></label>
 <label className="block text-sm">Email address<Input required type="email" maxLength={254} value={invite.email} onChange={e=>update("email",e.target.value)}/></label>
 <label className="block text-sm">WhatsApp number<Input required type="tel" value={invite.phone} onChange={e=>update("phone",e.target.value)}/></label>
 <label className="block text-sm">Valid for<select className={field} value={invite.validityDays} onChange={e=>update("validityDays",e.target.value)}><option value="1">24 hours</option><option value="3">3 days</option><option value="7">7 days</option></select></label>
 <p className="text-xs text-stone-500 sm:col-span-2">Activation creates a location Admin account with standard admin access for the selected food court only. Share the link privately.</p>
 {create.isError&&<p role="alert" className="text-sm text-red-700 sm:col-span-2">{message(create.error)}</p>}
 <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={create.isPending||!invite.locationId}>Generate onboarding link</Button><Button type="button" variant="outline" onClick={onClose}>Cancel</Button></div></form></CompactDialog>
 {shared&&<div className="mt-4 space-y-3 rounded-xl border border-green-200 bg-green-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{shared.activation?"Activation link generated":"Onboarding link generated"}</strong><Button variant="outline" disabled={emailDelivery.isPending} onClick={()=>{setShared(null);emailDelivery.reset();}}>Dismiss</Button></div><p className="text-sm">Send privately to {shared.contactName}. This link is shown only once; reissue it if lost. Send email directly from Bro &amp; Bro, or share through WhatsApp.</p><Input readOnly value={shared.link} aria-label="Secure invitation link" onFocus={e=>e.target.select()}/><div className="flex flex-wrap gap-2"><Button onClick={copy}>{copied?"Copied":"Copy link"}</Button><Button variant="outline" disabled={emailDelivery.isPending||emailDelivery.isSuccess} onClick={()=>emailDelivery.mutate({id:shared.id,token:shared.token})}>{emailDelivery.isPending?"Sending email…":emailDelivery.isSuccess?"Email accepted":"Send email"}</Button><a className="rounded-md border bg-white px-3 py-2 text-sm" target="_blank" rel="noopener noreferrer" href={"https://wa.me/"+(shared.phone||"").replace(/\D/g,"").replace(/^([6-9]\d{9})$/,"91$1")+"?text="+encodeURIComponent(inviteText)}>Share via WhatsApp</a></div>{emailDelivery.isSuccess&&<p role="status" className="text-sm text-green-800">Email accepted by the email provider for {shared.email}. Inbox delivery is not yet confirmed.</p>}{emailDelivery.isError&&<p role="alert" className="text-sm text-red-700">{message(emailDelivery.error)}</p>}</div>}
 <div className="mt-4 grid gap-2 sm:grid-cols-2">{apps.isLoading?<p>Loading invitations…</p>:apps.isError?<p role="alert">Unable to load applications.</p>:!apps.data?.length?<div className="sm:col-span-2"><EmptyState Icon={EnvelopeSimpleIcon} title="No invitations yet" description="Generate a link to onboard your first operator."/></div>:apps.data.map(a=><article key={a.id} className="min-w-0 space-y-2 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-1"><strong className="break-words">{a.legalName||a.businessName}</strong><span className="rounded bg-stone-100 px-2 py-1 text-xs">{statusLabel[a.status]||a.status}</span></div><p className="text-sm">{a.locationName} · {a.contactName}</p><p className="break-words text-xs text-stone-500">{a.email} · {a.phone}</p>{a.emailStatus&&<p className="text-xs text-stone-500">Email: {({EMAIL_ACCEPTED:"Accepted by provider",EMAIL_REJECTED:"Rejected by provider",EMAIL_UNCONFIRMED:"Acceptance unconfirmed",EMAIL_ATTEMPTED:"Attempted"})[a.emailStatus]||"Not sent"}{a.emailAttemptAt?" · "+new Date(a.emailAttemptAt).toLocaleString():""}</p>}{["INVITED","CHANGES_REQUIRED","APPROVED"].includes(a.status)&&<p className="text-xs text-stone-500">Link expires: {new Date(a.status==="APPROVED"?a.activationExpiresAt:a.inviteExpiresAt).toLocaleString()}</p>}
 <div className="flex flex-wrap gap-2">{a.legalName&&<Button variant="outline" onClick={()=>{setSelected(a.id);setReview(a.currentAgreementState==="EXECUTION_RECORDED"?{...reviewEmpty,platformCommission:String(a.agreementPlatformCommission),spaceCommission:String(a.agreementSpaceCommission),settlementCycle:a.agreementSettlementCycle,agreementReference:"BB-AGR-"+a.currentAgreementId}:reviewEmpty);action.reset();}}>Review application</Button>}{["INVITED","CHANGES_REQUIRED","APPROVED"].includes(a.status)&&<Button variant="outline" disabled={action.isPending} onClick={()=>{if(window.confirm("Reissue a link? The previous link will stop working."))run(a,"reissue");}}>Reissue link</Button>}{!["ACTIVE","REVOKED"].includes(a.status)&&<Button variant="outline" disabled={action.isPending} onClick={()=>{if(window.confirm("Revoke this application and invalidate its links?"))run(a,"revoke");}}>Revoke</Button>}</div></article>)}</div>
 {action.isError&&<p className="mt-3 text-sm text-red-700" role="alert">{message(action.error)}</p>}
 <CompactDialog open={Boolean(selectedApp)} onClose={()=>setSelected(null)} title={selectedApp?"Application #"+selectedApp.id:"Application"} description="Review business information and approve commercial terms.">{selectedApp&&<div className="space-y-3">{action.isError&&<p role="alert" className="text-sm text-red-700">{message(action.error)}</p>}<dl className="grid gap-2 text-sm sm:grid-cols-2">{[["Legal name",selectedApp.legalName],["Trade name",selectedApp.tradeName],["Business type",selectedApp.businessType],["Address",selectedApp.businessAddress],["GSTIN",selectedApp.gstin],["FSSAI",selectedApp.fssai],["Review note",selectedApp.reviewNote],["Agreement reference",selectedApp.agreementReference]].map(([l,v])=><div key={l} className="min-w-0"><dt className="text-xs text-stone-500">{l}</dt><dd className="break-words">{v||"Not provided"}</dd></div>)}</dl>
 {["SUBMITTED","APPROVED","ACTIVE"].includes(selectedApp.status)&&<OperatorBankReview key={selectedApp.id} application={selectedApp} onChange={()=>apps.refetch()}/>}
 {selectedApp.status==="SUBMITTED"&&<form className="grid gap-3 border-t pt-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();if(window.confirm("Approve the verified application and commercial terms? Activation will assign this food court and create its location Admin account."))run(selectedApp,"approve",{platformCommission:review.platformCommission,spaceCommission:review.spaceCommission,settlementCycle:review.settlementCycle,agreementReference:review.agreementReference,verified:review.verified});}}>
 <h4 className="font-semibold sm:col-span-2">Approve commercial terms</h4>{selectedApp.agreementRequired&&<div className="sm:col-span-2 rounded-lg border p-3 text-sm"><p>{selectedApp.currentAgreementState==="EXECUTION_RECORDED"?"Execution evidence recorded. Rates must match the issued agreement.":"Complete agreement issuance and execution verification first."}</p><a className="underline" href="/admin/agreements">Open Agreement Management</a></div>}
 <label className="block text-sm">Platform fee (%)<Input required type="number" min="0" max="100" step=".01" value={review.platformCommission} onChange={e=>rev("platformCommission",e.target.value)}/></label>
 <label className="block text-sm">Revenue share (%)<Input required type="number" min="0" max="100" step=".01" value={review.spaceCommission} onChange={e=>rev("spaceCommission",e.target.value)}/></label>
 <label className="block text-sm">Settlement cycle<select required className={field} value={review.settlementCycle} onChange={e=>rev("settlementCycle",e.target.value)}><option value="">Select cycle</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
 <label className="block text-sm">Signed / agreed operating agreement reference<Input required maxLength={200} value={review.agreementReference} onChange={e=>rev("agreementReference",e.target.value)}/></label>
 <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={review.verified} onChange={e=>rev("verified",e.target.checked)}/>I verified applicable registration documents, contact identity and the operating agreement; I authorize this location to become operator-managed when activated.</label>
 <div className="sm:col-span-2"><Button disabled={action.isPending||(selectedApp.agreementRequired&&selectedApp.currentAgreementState!=="EXECUTION_RECORDED")||!selectedApp.bankVerifiedAt||!review.verified||review.platformCommission===""||review.spaceCommission===""||Number(review.platformCommission)+Number(review.spaceCommission)>100||!review.settlementCycle||!review.agreementReference.trim()} type="submit">Approve &amp; generate activation link</Button></div>
 <label className="block text-sm sm:col-span-2">Corrections required<textarea rows={2} maxLength={1000} className="w-full rounded border p-2" value={review.note} onChange={e=>rev("note",e.target.value)}/></label>
 <div className="sm:col-span-2"><Button type="button" variant="outline" disabled={action.isPending||!review.note.trim()} onClick={()=>run(selectedApp,"request-changes",{note:review.note})}>Request changes &amp; generate link</Button></div></form>}
 </div>}</CompactDialog></section>;
}

function BankDetailsReveal({id}){
 const [details,setDetails]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const reveal=async()=>{setBusy(true);setError("");try{const r=await apiClient.get(onboardingBase+"/"+id+"/bank");setDetails(r.data);}catch(e){setError(message(e));}finally{setBusy(false);}};
 return <div className="mt-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>details?setDetails(null):reveal()}>{details?"Hide account number":"Reveal bank details"}</Button>{details&&<p className="mt-2 break-all">Account number: {details.accountNumber}</p>}{error&&<p role="alert">{error}</p>}</div>;
}
function OperatorBankReview({application,onChange}){
 const emptyBank={accountHolder:"",bankName:"",accountNumber:"",confirmAccountNumber:"",ifsc:""};
 const [form,setForm]=useState(emptyBank),[editing,setEditing]=useState(false),[reference,setReference]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const basePath=onboardingBase+"/"+application.id+"/bank";
 const submit=async(e)=>{e.preventDefault();setError("");if(form.accountNumber!==form.confirmAccountNumber){setError("Account numbers do not match.");return;}setBusy(true);try{await apiClient.post(basePath,form);setForm(emptyBank);setEditing(false);await onChange();}catch(e){setError(message(e));}finally{setBusy(false);}};
 const verify=async()=>{if(!reference.trim()||!window.confirm("Confirm you independently verified the bank account and account holder against reliable bank evidence?"))return;setBusy(true);setError("");try{await apiClient.post(basePath+"/verify",{reference});setReference("");await onChange();}catch(e){setError(message(e));}finally{setBusy(false);}};
 return <section className="rounded-lg border p-3 space-y-2 text-sm"><h3 className="font-semibold">Payout bank account</h3>{application.bankLast4?<><p>{application.accountHolder} · {application.bankName} · •••• {application.bankLast4} · {application.ifsc}</p><p>{application.bankVerifiedAt?"Verified":"Not verified — payout blocked"}</p><BankDetailsReveal key={application.bankLast4+"-"+application.ifsc} id={application.id}/></>:<p>Bank details missing.</p>}
 <Button type="button" variant="outline" onClick={()=>{setEditing(!editing);setForm(emptyBank);}}>{editing?"Cancel editing":application.bankLast4?"Replace bank details":"Add bank details"}</Button>
 {editing&&<form className="grid gap-2" onSubmit={submit}>{[["accountHolder","Account holder name"],["bankName","Bank name"],["accountNumber","Account number"],["confirmAccountNumber","Confirm account number"],["ifsc","IFSC"]].map(([k,label])=><label key={k}>{label}<Input required maxLength={k==="ifsc"?11:k.includes("umber")?34:160} value={form[k]} onChange={e=>setForm(f=>({...f,[k]:k==="ifsc"?e.target.value.toUpperCase():e.target.value}))}/></label>)}<Button type="submit" disabled={busy}>Save unverified bank details</Button></form>}
 {application.bankLast4&&!application.bankVerifiedAt&&!editing&&<><label className="block">Bank verification evidence reference<Input value={reference} maxLength={200} onChange={e=>setReference(e.target.value)}/></label><Button type="button" disabled={busy||!reference.trim()} onClick={verify}>Verify bank account</Button><p className="text-xs text-stone-500">Manual verification only. Check account ownership and bank evidence before confirming.</p></>}
 {error&&<p role="alert" className="text-red-700">{error}</p>}</section>;
}
