import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {RoleGuard} from "@/components/RoleGuard";
import {ROLE,hasRole} from "@/lib/roles";
import {useLocation} from "@/context/LocationContext";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/services";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

export const Route=createFileRoute("/admin/stock-management")({component:()=> <RoleGuard roles={[ROLE.SUPER_ADMIN,ROLE.ADMIN,ROLE.MANAGER]}><StockPage/></RoleGuard>});
const actions={PURCHASE:["Purchase / restock","ADD"],OPENING_STOCK:["Opening stock received","ADD"],RETURN:["Stock returned","ADD"],DAMAGE:["Damage","REMOVE"],WASTAGE:["Wastage","REMOVE"],ADJUSTMENT:["Physical count adjustment","SET"]};
const labels={...Object.fromEntries(Object.entries(actions).map(([k,v])=>[k,v[0]])),ORDER_DEDUCTION:"Order consumption",ORDER_CANCEL_RESTORE:"Order cancellation restore",SET_QUANTITY:"Quantity set",SALE:"Manual sale"};
const endpoint="/admin/inventory";
function StockPage(){
 const {activeLocationId,activeLocation,isLoading}=useLocation();const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food court…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a specific food court to manage stock.</p>;
 if(!hasRole(user,[ROLE.SUPER_ADMIN,ROLE.ADMIN,ROLE.MANAGER],activeLocationId))return <p role="alert" className="p-4">You do not have inventory access for this food court.</p>;
 return <StockWorkspace key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>;
}
function StockWorkspace({locationId,name,userId}){
 const qc=useQueryClient();const [search,setSearch]=useState(""),[low,setLow]=useState(false),[page,setPage]=useState(0),[selected,setSelected]=useState(null);
 const [type,setType]=useState("PURCHASE"),[quantity,setQuantity]=useState(""),[reason,setReason]=useState(""),[reference,setReference]=useState(""),[historyPage,setHistoryPage]=useState(0);
 const key=["inventory","workspace",userId,locationId];
 const rows=useQuery({queryKey:[...key,search,low,page],queryFn:async()=> (await apiClient.get(endpoint+"/items",{params:{locationId,search,lowStockOnly:low,page,size:20,sort:"availableQuantity,asc"}})).data});
 const history=useQuery({queryKey:[...key,"audit",selected,historyPage],enabled:selected!=null,queryFn:async()=> (await apiClient.get(endpoint+"/"+selected+"/audit",{params:{page:historyPage,size:20}})).data});
 const move=useMutation({mutationFn:()=>apiClient.post("/api/v1/inventory/movement",{menuItemId:selected,operation:actions[type][1],movementType:type,quantity:Number(quantity),reason:reason.trim(),referenceId:reference.trim()||null}),onSuccess:()=>{setQuantity("");setReason("");setReference("");setHistoryPage(0);qc.invalidateQueries({queryKey:["inventory"]});qc.invalidateQueries({queryKey:["menu"]});}});
 const choose=id=>{setSelected(id);setType("PURCHASE");setQuantity("");setReason("");setReference("");setHistoryPage(0);move.reset();};
 const item=rows.data?.content?.find(x=>x.menuItemId===selected);
 const field="flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";
 const valid=quantity!==""&&Number.isSafeInteger(Number(quantity))&&Number(quantity)>=(type==="ADJUSTMENT"?0:1)&&reason.trim().length>0;
 return <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6" data-testid="stock-management-workspace">
 <header><h1 className="text-xl font-bold">Stock management</h1><p className="text-sm text-stone-500">{name} · Tracked menu items</p></header>
 <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3"><Input className="min-w-0 flex-1" aria-label="Search stock" placeholder="Search menu items" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={low} onChange={e=>{setLow(e.target.checked);setPage(0);}}/>Low stock only</label></div>
 {rows.isPending?<p role="status">Loading stock…</p>:rows.isError?<div role="alert">Unable to load stock. <Button variant="outline" onClick={()=>rows.refetch()}>Retry</Button></div>:<section className="rounded-xl border bg-white p-3">
 <p className="mb-2 text-xs text-stone-500">{rows.data.totalElements??0} tracked items</p>
 {!(rows.data.content||[]).length?<p className="p-3 text-sm text-stone-500">No tracked items match. Unlimited menu items are not included.</p>:(rows.data.content||[]).map(x=><button key={x.menuItemId} type="button" aria-pressed={selected===x.menuItemId} onClick={()=>choose(x.menuItemId)} className="flex w-full items-center justify-between gap-2 border-b p-3 text-left last:border-0 aria-pressed:bg-stone-100"><div className="min-w-0"><p className="break-words font-semibold text-sm">{x.itemName}</p><p className="text-xs text-stone-500">{x.isLowStock?"Low stock · ":""}Threshold {x.lowStockThreshold} · {x.isHidden?"Hidden":"Visible"}</p></div><strong className="shrink-0">{x.availableQuantity} units</strong></button>)}
 <div className="mt-2 flex items-center justify-between gap-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-xs">Page {page+1}</span><Button size="sm" variant="outline" disabled={page+1>=(rows.data.totalPages??0)} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
 </section>}
 {selected!=null&&<section className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{item?.itemName||"Selected item"} · Stock movement</h2><Button size="sm" variant="outline" onClick={()=>setSelected(null)}>Close</Button></div>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();if(valid)move.mutate();}}>
 <label className={field}>Movement<select className="h-10 rounded-md border bg-white px-2" value={type} onChange={e=>setType(e.target.value)}>{Object.entries(actions).map(([k,v])=><option key={k} value={k}>{v[0]}</option>)}</select></label>
 <label className={field}>{type==="ADJUSTMENT"?"New physical count":"Units"}<Input type="number" min={type==="ADJUSTMENT"?0:1} step="1" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
 <label className={field}>Reason<Input required maxLength={240} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <label className={field}>Reference (optional)<Input maxLength={100} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 <p className="text-xs text-stone-500 sm:col-span-2">Orders already deduct stock automatically. Do not enter a second deduction for an order. A physical count replaces available quantity.</p>
 <Button type="submit" disabled={!valid||move.isPending}>{move.isPending?"Recording…":"Record movement"}</Button>
 {move.isError&&<p role="alert" className="text-sm text-red-700">Movement rejected. Check available stock and location access.</p>}
 {move.isSuccess&&<p role="status" className="text-sm text-green-700">Movement recorded.</p>}
 </form>
 <h3 className="border-t pt-3 font-semibold">Movement history</h3>
 {history.isPending?<p role="status">Loading history…</p>:history.isError?<p role="alert">Unable to load movement history.</p>:<>{!(history.data.content||[]).length?<p className="text-sm text-stone-500">No movements recorded.</p>:(history.data.content||[]).map(a=><article key={a.id} className="border-b py-2 last:border-0"><div className="flex justify-between gap-2 text-sm"><strong>{labels[a.actionType]||String(a.actionType).replaceAll("_"," ")}</strong><span>{a.oldQuantity??"—"} → {a.newQuantity??"—"}</span></div><p className="break-words text-xs text-stone-500">{a.reason||"Automatic movement"}{a.referenceId?" · "+a.referenceId:""}</p><p className="text-xs text-stone-500">{a.createdAt?new Date(a.createdAt).toLocaleString("en-IN"):""}</p></article>)}<div className="flex justify-between"><Button size="sm" variant="outline" disabled={historyPage===0} onClick={()=>setHistoryPage(p=>p-1)}>Previous</Button><Button size="sm" variant="outline" disabled={historyPage+1>=(history.data.totalPages??0)} onClick={()=>setHistoryPage(p=>p+1)}>Next</Button></div></>}
 </section>}
 </main>;
}
