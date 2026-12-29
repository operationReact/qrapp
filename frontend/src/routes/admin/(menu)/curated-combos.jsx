import {createFileRoute,Link} from "@tanstack/react-router";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {useLocation} from "@/context/LocationContext";
import {menuOptions} from "@/query/options/menu";
import {listCuratedCombos,saveCuratedCombo,deleteCuratedCombo} from "@/services/comboService";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import AdminHeader from "@/components/admin/AdminHeader";
import {toast} from "sonner";

export const Route=createFileRoute("/admin/(menu)/curated-combos")({component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><CuratedCombos /></RoleGuard>});
const money=n=>n==null?"—":Number(n).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});
const isSku=m=>String(m.category?.name??m.category??"").toLowerCase().includes("combo");
const empty=()=>({name:"",description:"",sellableMenuItemId:"",items:[{menuItemId:"",quantity:1},{menuItemId:"",quantity:1}],active:false,displayPriority:0,version:null});
const errorText=e=>e?.response?.data?.message||e?.response?.data?.detail||"Could not save. Check the location, items and prices.";
function Editor({initial,menu,pending,onSave,onCancel}){
 const [form,setForm]=useState(()=>initial?{name:initial.name,description:initial.description??"",sellableMenuItemId:initial.sellableMenuItemId??"",items:initial.items.map(i=>({menuItemId:i.menuItemId,quantity:i.quantity})),active:initial.active,displayPriority:initial.displayPriority,version:initial.version}:empty());
 const sku=menu.find(i=>String(i.id)===String(form.sellableMenuItemId));
 const selected=form.items.map(l=>menu.find(i=>String(i.id)===String(l.menuItemId)));
 const total=form.items.reduce((s,l,i)=>s+Number(selected[i]?.price??0)*Number(l.quantity||0),0);
 const price=Number(sku?.price??0);
 const valid=!!form.name.trim()&&sku&&selected.every(i=>i&&Number(i.price)>0)&&form.items.length>=2&&form.items.every(i=>Number.isInteger(Number(i.quantity))&&Number(i.quantity)>=1&&Number(i.quantity)<=20)&&new Set(form.items.map(i=>String(i.menuItemId))).size===form.items.length&&price>0&&total>price;
 const field=(k,v)=>setForm(p=>({...p,[k]:v}));
 const line=(i,k,v)=>setForm(p=>({...p,items:p.items.map((l,j)=>i===j?{...l,[k]:v}:l)}));
 const input="w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
 return <form onSubmit={e=>{e.preventDefault();if(valid)onSave({...form,sellableMenuItemId:Number(form.sellableMenuItemId),items:form.items.map(l=>({menuItemId:Number(l.menuItemId),quantity:Number(l.quantity)})),displayPriority:Number(form.displayPriority)});}} className="space-y-4">
  <label className="grid gap-1 text-sm font-medium">Combo name<input required maxLength={150} className={input} value={form.name} onChange={e=>field("name",e.target.value)}/></label>
  <label className="grid gap-1 text-sm font-medium">Description<textarea rows={2} maxLength={1000} className={input} value={form.description} onChange={e=>field("description",e.target.value)}/></label>
  <label className="grid gap-1 text-sm font-medium">Sellable combo product<select required className={input} value={form.sellableMenuItemId} onChange={e=>field("sellableMenuItemId",e.target.value)}><option value="">Choose a product in the Combos category</option>{menu.filter(isSku).map(i=><option key={i.id} value={i.id}>{i.name} · {money(i.price)}</option>)}</select></label>
  <p className="text-xs text-muted-foreground">The linked menu product supplies the selling price, photo, tax and stock. <Link to="/admin/menu" className="underline">Manage menu products</Link>. Component stock is not automatically deducted.</p>
  <div className="space-y-2"><h3 className="font-semibold text-sm">Included items</h3>{form.items.map((l,i)=><div key={i} className="flex items-center gap-2"><select required aria-label={"Component "+(i+1)} className={input} value={l.menuItemId} onChange={e=>line(i,"menuItemId",e.target.value)}><option value="">Select item</option>{menu.filter(m=>!isSku(m)&&(String(m.id)===String(l.menuItemId)||!form.items.some((x,j)=>j!==i&&String(x.menuItemId)===String(m.id)))).map(m=><option key={m.id} value={m.id}>{m.name} · {money(m.price)}</option>)}</select><input aria-label={"Quantity "+(i+1)} type="number" min={1} max={20} className="w-16 rounded-lg border px-2 py-2" value={l.quantity} onChange={e=>line(i,"quantity",e.target.value)}/><Button type="button" variant="ghost" disabled={form.items.length<=2} onClick={()=>field("items",form.items.filter((_,j)=>j!==i))} aria-label={"Remove component "+(i+1)}>×</Button></div>)}<Button type="button" variant="outline" disabled={form.items.length>=12} onClick={()=>field("items",[...form.items,{menuItemId:"",quantity:1}])}>+ Add item</Button></div>
  <div className="rounded-xl border bg-muted/30 p-3 grid grid-cols-3 gap-2 text-sm"><div><p className="text-xs text-muted-foreground">Separately</p><strong>{money(total)}</strong></div><div><p className="text-xs text-muted-foreground">Combo price</p><strong>{money(price)}</strong></div><div><p className="text-xs text-muted-foreground">Savings</p><strong>{money(Math.max(0,total-price))}</strong></div>{sku&&price>=total&&<p className="col-span-3 text-xs text-destructive">Set a selling price below the component total.</p>}</div>
  <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={form.active} onChange={e=>field("active",e.target.checked)}/>Publish in customer Combo Deals</label>
  <label className="grid gap-1 text-sm">Display priority<input className={input} type="number" min={0} max={1000} value={form.displayPriority} onChange={e=>field("displayPriority",e.target.value)}/></label>
  <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={!valid||pending}>{pending?"Saving…":"Save combo"}</Button></div>
 </form>;
}
function CuratedCombos(){
 const {activeLocationId:locationId}=useLocation();const qc=useQueryClient();
 const [editor,setEditor]=useState(null),[removing,setRemoving]=useState(null);
 const query=useQuery({queryKey:["curated-combos",locationId],queryFn:()=>listCuratedCombos(locationId),enabled:!!locationId});
 const mq=useQuery(menuOptions({locationId}));const menu=Array.isArray(mq.data)?mq.data:mq.data?.content??[];
 const refresh=loc=>{qc.invalidateQueries({queryKey:["curated-combos",loc]});qc.invalidateQueries({queryKey:["combos","public",loc]});};
 const save=useMutation({mutationFn:({id,data,location})=>saveCuratedCombo(location,id,data),onSuccess:(_,v)=>{refresh(v.location);setEditor(null);toast.success("Combo saved");},onError:e=>toast.error(errorText(e))});
 const remove=useMutation({mutationFn:({id,version,location})=>deleteCuratedCombo(location,id,version),onSuccess:(_,v)=>{refresh(v.location);setRemoving(null);toast.success("Combo removed");},onError:e=>toast.error(errorText(e))});
 const combos=Array.isArray(query.data)?query.data:[];
 return <main className="min-h-screen bg-background px-4 pb-24 pt-4 space-y-4">
  <AdminHeader title="Combo Deals" subtitle="Fixed meal bundles" className="sr-only"/>
  <div className="flex items-start justify-between gap-2"><div><h1 className="text-xl font-bold">Combo Deals</h1><p className="text-sm text-muted-foreground">Manage fixed bundles for this location.</p></div><Button disabled={!locationId||mq.isLoading||mq.isError} onClick={()=>setEditor({location:locationId,id:null})}>+ Create combo</Button></div>
  {!locationId?<p className="rounded-xl border p-4">Select a location.</p>:query.isLoading?<p>Loading combos…</p>:query.isError?<p role="alert">Could not load combos. <button className="underline" onClick={()=>query.refetch()}>Retry</button></p>:combos.length===0?<div className="rounded-xl border bg-card p-6"><h2 className="font-semibold">No fixed combos yet</h2><p className="text-sm text-muted-foreground">Create a deal from two or more menu items.</p></div>:<div className="grid gap-3 md:grid-cols-2">{combos.map(c=><article key={c.id} className="rounded-xl border bg-card p-4 space-y-2"><div className="flex justify-between gap-2"><h2 className="font-semibold">{c.name}</h2><span className="text-xs">{c.active?"Published":"Inactive"}</span></div><p className="text-sm text-muted-foreground">{c.items.map(i=>i.quantity+" × "+i.name).join(" · ")}</p><p className="font-semibold">{money(c.comboPrice)} <span className="ml-2 text-xs font-normal text-muted-foreground line-through">{money(c.originalPrice)}</span></p>{!c.sellableMenuItemId&&<p className="text-xs text-amber-700">Link a checkout product before publishing.</p>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setEditor({location:locationId,id:c.id,initial:c})}>Edit</Button><Button variant="ghost" onClick={()=>setRemoving({...c,location:locationId})}>Remove</Button></div></article>)}</div>}
  <Dialog open={!!editor&&editor.location===locationId} onOpenChange={v=>!v&&setEditor(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{editor?.id?"Edit combo":"Create combo deal"}</DialogTitle><DialogDescription>Choose the checkout product and included items.</DialogDescription></DialogHeader>{editor&&<Editor key={editor.id??"new"} initial={editor.initial} menu={menu} pending={save.isPending} onCancel={()=>setEditor(null)} onSave={data=>save.mutate({id:editor.id,location:editor.location,data})}/>}</DialogContent></Dialog>
  <Dialog open={!!removing&&removing.location===locationId} onOpenChange={v=>!v&&setRemoving(null)}><DialogContent><DialogHeader><DialogTitle>Remove combo deal?</DialogTitle><DialogDescription>The promotional listing is removed. Its menu product is not deleted.</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setRemoving(null)}>Cancel</Button><Button variant="destructive" disabled={remove.isPending} onClick={()=>remove.mutate(removing)}>Remove</Button></div></DialogContent></Dialog>
 </main>;
}
