import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SparkleIcon, ForkKnifeIcon, LightningIcon, MagicWandIcon, CaretRightIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { useLocation } from "@/context/LocationContext";
import { ROLE } from "@/lib/roles";
import { menuOptions } from "@/query/options/menu";
import { recommendationRulesOptions, autoSuggestionsOptions } from "@/query/options/recommendations";
import { getCartRecommendations } from "@/services/recommendation-service";
import { formatCurrency } from "@/lib/utils";

export const Route = createFileRoute("/admin/(growth)/recommendations")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN,ROLE.ADMIN]}><Workspace/></RoleGuard>,
});
const sources={FAMILY:"Food compatibility",MANUAL:"Manual pairing",AUTO:"Approved purchase pattern",UPSELL:"Cart rule"};
const emptyReasons={COMBO_BASKET:"The basket already contains a combo.",COMPLETE_MEAL:"The main, side and drink are already present.",NO_RELEVANT_PAIRING:"No known or approved compatible pairing.",NO_ELIGIBLE_PAIRING:"No compatible product passes availability, dietary, role and budget checks.",INVALID_BASKET:"One or more products are unavailable or outside this location.",PRICE_UNAVAILABLE:"A live selling price could not be verified.",LOCATION_REQUIRED:"Select a location.",EMPTY_CART:"Add a product to the preview."};
const links=[
 {to:"/admin/classification",label:"Product intelligence",description:"Review product roles, meal types and cuisines.",icon:ForkKnifeIcon},
 {to:"/admin/cart-rules",label:"Manual pairing overrides",description:"Manage exceptions and special product relationships.",icon:LightningIcon},
 {to:"/admin/auto-suggestions",label:"Learned pairings",description:"Review and approve or reject purchase patterns.",icon:MagicWandIcon},
];
function Workspace(){
 const {activeLocationId,isAllLocations}=useLocation();
 return <main className="mx-auto w-full max-w-5xl space-y-4 p-3 md:p-6" data-testid="recommendations-workspace">
   <header><h1 className="text-xl font-bold tracking-tight md:text-2xl">Recommendations &amp; Upselling</h1><p className="mt-1 text-sm text-muted-foreground">Relevant food pairings, not random extra products.</p></header>
   {!activeLocationId || isAllLocations ? <p className="rounded-xl border bg-card p-4 text-sm">Select a specific food court location to review its recommendations.</p> : <LocationWorkspace key={activeLocationId} locationId={activeLocationId}/>}
 </main>;
}
function LocationWorkspace({locationId}){
 const menuQuery=useQuery(menuOptions({locationId}));
 const rules=useQuery(recommendationRulesOptions(locationId));
 const learned=useQuery(autoSuggestionsOptions(locationId));
 const [search,setSearch]=useState("");
 const [selected,setSelected]=useState([]);
 const [request,setRequest]=useState(null);
 const items=(Array.isArray(menuQuery.data)?menuQuery.data:[]).filter(i=>i.available!==false && i.price!=null && Number(i.price)>0);
 const chosen=items.filter(i=>selected.includes(i.id));
 const total=chosen.reduce((sum,i)=>sum+Number(i.price),0);
 const preview=useQuery({queryKey:["recommendation-workspace-preview",locationId,request],queryFn:()=>getCartRecommendations(request),enabled:!!request,staleTime:0,retry:false});
 const toggle=id=>{setRequest(null);setSelected(old=>old.includes(id)?old.filter(i=>i!==id):[...old,id]);};
 const active=rules.isSuccess ? (rules.data||[]).filter(r=>r.isActive).length : "—";
 const pending=learned.isSuccess ? (learned.data||[]).filter(s=>s.status==="PENDING").length : "—";
 const approved=learned.isSuccess ? (learned.data||[]).filter(s=>s.status==="ACCEPTED").length : "—";
 return <>
  <section className="rounded-xl border bg-card p-4 space-y-3">
    <div className="flex items-center gap-2"><SparkleIcon size={20} className="text-primary"/><h2 className="font-semibold">How recommendations work</h2></div>
    <p className="text-sm text-muted-foreground">Food-family relationships, manual pairings and approved purchase patterns are ranked together. Location, stock, price, rejected pairings and basket completeness are checked before anything is shown.</p>
    <div className="grid grid-cols-3 gap-2">
      {[["Active rules",active],["Awaiting review",pending],["Approved pairs",approved]].map(([label,value])=><div key={label} className="min-w-0 rounded-lg border p-2"><div className="text-lg font-bold tabular-nums">{value}</div><p className="text-[11px] text-muted-foreground">{label}</p></div>)}
    </div>
    {(rules.isError||learned.isError)&&<p role="alert" className="text-xs text-destructive">Some configuration data could not be loaded.</p>}
    <p className="text-xs text-muted-foreground">Current policy: maximum two suggestions, up to 30% of the basket. Baskets under ₹100 receive at most one suggestion up to ₹30. Complete combos are skipped. Discounts remain in Promotions.</p>
  </section>
  <section className="rounded-xl border bg-card p-4 space-y-3">
    <h2 className="font-semibold">Live basket preview</h2>
    <p className="text-sm text-muted-foreground">Select menu items to test the same ranking used by the customer cart. No order is created.</p>
    <label className="block text-xs font-medium" htmlFor="rec-preview-search">Find products</label>
    <input id="rec-preview-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search menu" className="w-full rounded-lg border bg-background px-3 py-2 text-sm"/>
    {menuQuery.isLoading&&<p role="status" className="text-sm">Loading menu…</p>}
    {menuQuery.isError&&<p role="alert" className="text-sm text-destructive">Could not load products.</p>}
    <div className="max-h-52 overflow-y-auto divide-y rounded-lg border">
      {items.filter(i=>String(i.name||"").toLowerCase().includes(search.toLowerCase())).map(i=><label key={i.id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
        <input type="checkbox" checked={selected.includes(i.id)} onChange={()=>toggle(i.id)} className="size-4 accent-primary"/><span className="min-w-0 flex-1">{i.name}</span><span className="shrink-0 tabular-nums">{formatCurrency(i.price)}</span>
      </label>)}
      {!items.length&&!menuQuery.isLoading&&<p className="p-3 text-sm text-muted-foreground">No priced, available products returned.</p>}
    </div>
    <div className="flex flex-wrap gap-1.5">{chosen.map(i=><button type="button" key={i.id} onClick={()=>toggle(i.id)} className="rounded-full border px-2 py-1 text-xs" aria-label={"Remove "+i.name+" from preview"}>{i.name} ×</button>)}</div>
    <div className="flex items-center justify-between gap-2 text-sm"><span>{chosen.length} selected</span><strong>{formatCurrency(total)}</strong></div>
    <button type="button" disabled={!chosen.length||preview.isFetching} onClick={()=>{const next={itemIds:chosen.map(i=>i.id),cartTotal:total,locationId,maxResults:2};if(request&&JSON.stringify(request)===JSON.stringify(next))preview.refetch();else setRequest(next);}} className="w-full rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{preview.isFetching?"Checking…":"Preview recommendations"}</button>
    {request&&preview.isError&&<p role="alert" className="text-sm text-destructive">Preview failed. Try again.</p>}
    {request&&preview.isSuccess&&!preview.isFetching&&<div aria-live="polite" className="rounded-lg border p-3">
      <h3 className="text-sm font-semibold">Engine decision</h3>
      {!preview.data?.suggestions?.length?<p className="mt-1 text-sm text-muted-foreground">{emptyReasons[preview.data?.resolvedBy]||"No suitable recommendations."}</p>:<div className="divide-y">
        {preview.data.suggestions.map(s=><div key={s.itemId} className="flex items-start justify-between gap-2 py-2"><div className="min-w-0"><p className="text-sm font-medium">{s.itemName}</p><p className="text-xs text-muted-foreground">{s.reason||sources[s.source]||s.source}</p><p className="mt-0.5 text-xs text-muted-foreground">{sources[s.source]||s.source}{s.sourceFamily&&s.targetFamily?" · "+s.sourceFamily.replaceAll("_"," ").toLowerCase()+" → "+s.targetFamily.replaceAll("_"," ").toLowerCase():""}</p></div><strong className="text-sm tabular-nums">{formatCurrency(s.price)}</strong></div>)}
      </div>}
    </div>}
  </section>
  <section className="rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">Manage intelligence</h2>
    {links.map(({to,label,description,icon:Icon})=><Link key={to} to={to} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"><Icon size={20} className="shrink-0 text-primary"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{label}</p><p className="text-xs text-muted-foreground">{description}</p></div><CaretRightIcon size={16}/></Link>)}
  </section>
 </>;
}
