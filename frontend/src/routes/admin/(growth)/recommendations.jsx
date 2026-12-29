import { createFileRoute, Link } from "@tanstack/react-router";
import { useSeesPrices } from "@/hooks/useSeesPrices";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { SparkleIcon, ForkKnifeIcon, LightningIcon, MagicWandIcon, CaretRightIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { useLocation } from "@/context/LocationContext";
import { ROLE } from "@/lib/roles";
import { menuOptions } from "@/query/options/menu";
import { recommendationRulesOptions, autoSuggestionsOptions } from "@/query/options/recommendations";
import { getCartRecommendations, fetchRecommendationAnalytics, reviewSuggestion, fetchRecommendationPolicy, saveRecommendationPolicy, setRecommendationEnabled, fetchProductFamilies, saveProductFamily, fetchFamilyRelationships, saveFamilyRelationship, fetchRecommendationBlocks, blockRecommendationPair, unblockRecommendationPair } from "@/services/recommendation-service";
import { formatCurrency } from "@/lib/utils";

export const Route = createFileRoute("/admin/(growth)/recommendations")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN,ROLE.ADMIN]}><Workspace/></RoleGuard>,
});
const sources={FAMILY:"Food compatibility",MANUAL:"Manual pairing",AUTO:"Approved purchase pattern",UPSELL:"Cart rule"};
const emptyReasons={RECOMMENDATIONS_DISABLED:"Recommendations are off for this location.",COMBO_BASKET:"The basket already contains a combo.",COMPLETE_MEAL:"The main, side and drink are already present.",NO_RELEVANT_PAIRING:"No known or approved compatible pairing.",NO_ELIGIBLE_PAIRING:"No compatible product passes availability, dietary, role and budget checks.",INVALID_BASKET:"One or more products are unavailable or outside this location.",PRICE_UNAVAILABLE:"A live selling price could not be verified.",LOCATION_REQUIRED:"Select a location.",EMPTY_CART:"Add a product to the preview."};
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
 const seesPrices=useSeesPrices();
 const menuQuery=useQuery(menuOptions({locationId}));
 const rules=useQuery(recommendationRulesOptions(locationId));
 const learned=useQuery(autoSuggestionsOptions(locationId));
 const [tab,setTab]=useState("pairings");
 const [search,setSearch]=useState("");
 const [selected,setSelected]=useState([]);
 const [request,setRequest]=useState(null);
 const items=(Array.isArray(menuQuery.data)?menuQuery.data:[]).filter(i=>i.available!==false && i.price!=null && Number(i.price)>0);
 const chosen=items.filter(i=>selected.includes(i.id));
 const total=chosen.reduce((sum,i)=>sum+Number(i.price),0);
 const preview=useQuery({queryKey:["recommendation-workspace-preview",locationId,request],queryFn:()=>getCartRecommendations(request),enabled:!!request,staleTime:0,retry:false});
 const toggle=id=>{setRequest(null);setSelected(old=>old.includes(id)?old.filter(i=>i!==id):[...old,id]);};
 const client=useQueryClient();
 const blockKey=["growth","recommendation-blocks",locationId];
 const blocks=useQuery({queryKey:blockKey,queryFn:()=>fetchRecommendationBlocks(locationId),retry:false});
 const correction=useMutation({
   mutationFn:({sourceItemId,targetItemId,restore})=>restore?unblockRecommendationPair(locationId,sourceItemId,targetItemId):blockRecommendationPair(locationId,sourceItemId,targetItemId),
   onSuccess:()=>{client.invalidateQueries({queryKey:blockKey});client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});client.invalidateQueries({queryKey:["recommendation-workspace-preview",locationId]});setRequest(null);},
 });

 const policyKey=["growth","recommendation-policy",locationId];
 const policy=useQuery({queryKey:policyKey,queryFn:()=>fetchRecommendationPolicy(locationId),retry:false});
 const [draftMode,setDraftMode]=useState(null);
 const updatePolicy=useMutation({
   mutationFn:mode=>saveRecommendationPolicy(locationId,mode),
   onSuccess:data=>{
     client.setQueryData(policyKey,data);
     setDraftMode(null);setRequest(null);
     client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});
     client.invalidateQueries({queryKey:["recommendation-workspace-preview",locationId]});
   },
 });
 const master=useMutation({
   mutationFn:enabled=>setRecommendationEnabled(locationId,enabled),
   onSuccess:data=>{
     client.setQueryData(policyKey,data);
     setDraftMode(null);setRequest(null);
     client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});
     client.invalidateQueries({queryKey:["recommendation-workspace-preview",locationId]});
   },
 });
 const enabled=policy.data?.enabled ?? (policy.data?.mode==="OFF"?false:policy.isSuccess);
 const preferred=policy.data?.preferredMode ?? (policy.data?.mode==="GENTLE"?"GENTLE":"BALANCED");
 const mode=draftMode??preferred;
 const modeOptions=[
   {id:"BALANCED",label:"Balanced (recommended)",description:"Up to 2 relevant suggestions within 30% of the basket. Small orders: one up to ₹30."},
   {id:"GENTLE",label:"Gentle",description:"At most 1 suggestion within 20% of the basket. Small orders: one up to ₹20."},
 ];
 const review=useMutation({
   mutationFn:({id,action})=>reviewSuggestion(id,action,locationId),
   onSuccess:()=>{client.invalidateQueries({queryKey:["growth","suggestions"]});client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});setRequest(null);},
 });
 const performance=useQuery({queryKey:["growth","rec-analytics",locationId],queryFn:()=>fetchRecommendationAnalytics(locationId),enabled:tab==="performance",staleTime:30000});
 const pendingPairs=(Array.isArray(learned.data)?learned.data:[]).filter(s=>s.status==="PENDING"&&Number(s.coCount)>=5&&Number(s.confidence)>=0.25);
 const active=rules.isSuccess ? (rules.data||[]).filter(r=>r.isActive).length : "—";
 const approved=learned.isSuccess ? (learned.data||[]).filter(s=>s.status==="ACCEPTED").length : "—";
 return <>
  <section className="rounded-xl border bg-card p-4 space-y-2" aria-label="Current recommendation mode">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0"><h2 className="text-sm font-semibold">Recommendation engine</h2><p className="text-xs text-muted-foreground">Customer recommendations at this location</p></div>
      <button type="button" role="switch" aria-label="Enable recommendation engine" aria-checked={!!enabled}
        disabled={!policy.isSuccess||master.isPending||updatePolicy.isPending}
        onClick={()=>{updatePolicy.reset();master.mutate(!enabled);}}
        className={"relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 "+(enabled?"bg-primary":"bg-muted-foreground/40")}>
        <span className={"absolute top-1 size-5 rounded-full bg-white shadow transition-transform "+(enabled?"translate-x-6":"translate-x-1")+" left-0"}/>
      </button>
    </div>
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="font-semibold">{policy.isSuccess?(enabled?"Enabled":"Off"):policy.isError?"Unavailable":"Loading…"}</span>
      {policy.isSuccess&&<span className="text-muted-foreground">Preferred mode: {preferred==="GENTLE"?"Gentle":"Balanced"}</span>}
    </div>
    {policy.isSuccess&&!enabled&&<p className="text-xs text-muted-foreground">No cart recommendations are served here. Your pairings and preferred mode are retained.</p>}
    {master.isPending&&<p role="status" className="text-xs text-muted-foreground">Saving engine setting…</p>}
    {master.isError&&<p role="alert" className="text-xs text-destructive">Could not change the engine setting. Please retry.</p>}
    {master.isSuccess&&<p role="status" className="text-xs text-muted-foreground">Recommendation engine setting saved.</p>}
  </section>
  <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Recommendation sections">
    {[["pairings","Smart Pairings"],["preview","Test Recommendations"],["performance","Performance"]].map(([id,label])=>
      <button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)} className={"min-w-0 rounded-lg px-1.5 py-2 text-xs font-semibold leading-tight md:text-sm "+(tab===id?"bg-card text-foreground shadow-sm":"text-muted-foreground")}>{label}</button>)}
  </div>
  {tab==="pairings"&&<section className="rounded-xl border bg-card p-4 space-y-4">
    <div className="flex items-center gap-2"><SparkleIcon size={20} className="text-primary"/><h2 className="font-semibold">Smart Pairings</h2></div>
    <p className="text-sm text-muted-foreground">Known food families are paired automatically when recommendations are enabled. Review new purchase-based suggestions only when needed.</p>
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Ready to review</p><p className="text-xl font-bold">{learned.isSuccess?pendingPairs.length:"—"}</p></div>
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Approved purchase pairs</p><p className="text-xl font-bold">{approved}</p></div>
    </div>
    {learned.isLoading&&<p role="status" className="text-sm">Checking purchase pairings…</p>}
    {learned.isError&&<p role="alert" className="text-sm text-destructive">Could not load purchase pairings.</p>}
    {learned.isSuccess&&!pendingPairs.length&&<div className="rounded-lg bg-muted/50 p-3 text-sm">No new eligible purchase pairings to review. Known food families do not require approval.</div>}
    {pendingPairs.slice(0,3).map(s=><div key={s.id} className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-semibold">{s.itemAName} + {s.itemBName}</p>
      <p className="text-xs text-muted-foreground">Bought together in {s.coCount} recorded orders.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={review.isPending} aria-label={"Reject "+s.itemAName+" and "+s.itemBName} onClick={()=>review.mutate({id:s.id,action:"REJECT"})} className="rounded-lg border px-2 py-2 text-sm font-medium disabled:opacity-50">Reject</button>
        <button type="button" disabled={review.isPending} aria-label={"Approve "+s.itemAName+" and "+s.itemBName} onClick={()=>review.mutate({id:s.id,action:"ACCEPT"})} className="rounded-lg bg-primary px-2 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Approve</button>
      </div>
    </div>)}
    {review.isError&&<p role="alert" className="text-sm text-destructive">Could not save the decision. Please retry.</p>}
    <Link to="/admin/auto-suggestions" className="inline-flex items-center gap-1 text-sm font-medium text-primary">View all purchase pairings <CaretRightIcon size={14}/></Link>
    <div className="space-y-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Blocked pairings</h3>
      <p className="text-xs text-muted-foreground">Use Test Recommendations to block an unsuitable pairing. Restore removes only your explicit block; all other eligibility checks still apply.</p>
      {blocks.isLoading&&<p role="status" className="text-sm">Loading blocked pairings…</p>}
      {blocks.isError&&<p role="alert" className="text-sm text-destructive">Could not load blocked pairings.</p>}
      {blocks.isSuccess&&!blocks.data?.length&&<p className="text-sm text-muted-foreground">No explicit pairing blocks.</p>}
      {(Array.isArray(blocks.data)?blocks.data:[]).map(b=><div key={b.sourceItemId+":"+b.targetItemId} className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
        <span className="min-w-0 text-sm">{b.sourceName} → {b.targetName}</span>
        <button type="button" disabled={correction.isPending} aria-label={"Restore "+b.sourceName+" and "+b.targetName} onClick={()=>correction.mutate({...b,restore:true})} className="shrink-0 rounded-md border px-2 py-2 text-xs font-medium disabled:opacity-50">Restore</button>
      </div>)}
    </div>
  </section>}
  {tab==="preview"&&  <section className="rounded-xl border bg-card p-4 space-y-3">
    <h2 className="font-semibold">Live basket preview</h2>
    <p className="text-sm text-muted-foreground">Select menu items to test the same ranking used by the customer cart. No order is created.</p>
    <label className="block text-xs font-medium" htmlFor="rec-preview-search">Find products</label>
    <input id="rec-preview-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search menu" className="w-full rounded-lg border bg-background px-3 py-2 text-sm"/>
    {menuQuery.isLoading&&<p role="status" className="text-sm">Loading menu…</p>}
    {menuQuery.isError&&<p role="alert" className="text-sm text-destructive">Could not load products.</p>}
    <div className="max-h-52 overflow-y-auto divide-y rounded-lg border">
      {items.filter(i=>String(i.name||"").toLowerCase().includes(search.toLowerCase())).map(i=><label key={i.id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
        <input type="checkbox" checked={selected.includes(i.id)} onChange={()=>toggle(i.id)} className="size-4 accent-primary"/><span className="min-w-0 flex-1">{i.name}</span>{seesPrices&&<span className="shrink-0 tabular-nums">{formatCurrency(i.price)}</span>}
      </label>)}
      {!items.length&&!menuQuery.isLoading&&<p className="p-3 text-sm text-muted-foreground">No priced, available products returned.</p>}
    </div>
    <div className="flex flex-wrap gap-1.5">{chosen.map(i=><button type="button" key={i.id} onClick={()=>toggle(i.id)} className="rounded-full border px-2 py-1 text-xs" aria-label={"Remove "+i.name+" from preview"}>{i.name} ×</button>)}</div>
    <div className="flex items-center justify-between gap-2 text-sm"><span>{chosen.length} selected</span>{seesPrices&&<strong>{formatCurrency(total)}</strong>}</div>
    <button type="button" disabled={!chosen.length||preview.isFetching} onClick={()=>{const next={itemIds:chosen.map(i=>i.id),cartTotal:total,locationId,maxResults:2};if(request&&JSON.stringify(request)===JSON.stringify(next))preview.refetch();else setRequest(next);}} className="w-full rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{preview.isFetching?"Checking…":"Preview recommendations"}</button>
    {request&&preview.isError&&<p role="alert" className="text-sm text-destructive">Preview failed. Try again.</p>}
    {request&&preview.isSuccess&&!preview.isFetching&&<div aria-live="polite" className="rounded-lg border p-3">
      <h3 className="text-sm font-semibold">Engine decision</h3>
      {preview.data?.mealPeriod&&<p className="mt-1 text-xs text-muted-foreground">Current meal context: {preview.data.mealPeriod.toLowerCase().replaceAll("_"," ")} (India time)</p>}
      {!preview.data?.suggestions?.length?<p className="mt-1 text-sm text-muted-foreground">{emptyReasons[preview.data?.resolvedBy]||"No suitable recommendations."}</p>:<div className="divide-y">
        {preview.data.suggestions.map(s=><div key={s.itemId} className="flex items-start justify-between gap-2 py-2"><div className="min-w-0"><p className="text-sm font-medium">{s.itemName}</p><p className="text-xs text-muted-foreground">{s.reason||sources[s.source]||s.source}</p><p className="mt-0.5 text-xs text-muted-foreground">{sources[s.source]||s.source}{s.sourceFamily&&s.targetFamily?" · "+s.sourceFamily.replaceAll("_"," ").toLowerCase()+" → "+s.targetFamily.replaceAll("_"," ").toLowerCase():""}</p>{s.sourceItemId!=null&&chosen.some(i=>String(i.id)===String(s.sourceItemId))&&<button type="button" disabled={correction.isPending} onClick={()=>correction.mutate({sourceItemId:s.sourceItemId,targetItemId:s.itemId,restore:false})} className="mt-1 rounded-md border px-2 py-1.5 text-xs font-medium disabled:opacity-50" aria-label={"Block "+s.itemName+" with "+chosen.find(i=>String(i.id)===String(s.sourceItemId))?.name}>Don't suggest with {chosen.find(i=>String(i.id)===String(s.sourceItemId))?.name}</button>}</div><strong className="text-sm tabular-nums">{formatCurrency(s.price)}</strong></div>)}
      </div>}
    </div>}
  </section>}
  {tab==="performance"&&<section className="rounded-xl border bg-card p-4 space-y-3">
    <h2 className="font-semibold">Performance</h2>
    <p className="text-sm text-muted-foreground">Recorded recommendation interactions at this location, all time.</p>
    {performance.isLoading&&<p role="status" className="text-sm">Loading performance…</p>}
    {performance.isError&&<p role="alert" className="text-sm text-destructive">Performance could not be loaded.</p>}
    {performance.isSuccess&&<><div className="grid grid-cols-2 gap-2">
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Suggestions viewed</p><p className="text-xl font-bold tabular-nums">{performance.data?.recommendationViews??"—"}</p></div>
      <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Added to cart rate</p><p className="text-xl font-bold tabular-nums">{performance.data?.overallAcceptanceRate==null?"—":Number(performance.data.overallAcceptanceRate).toFixed(1)+"%"}</p></div>
    </div><h3 className="text-sm font-semibold">Verified purchases</h3>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Paid orders with accepted items</p><p className="text-xl font-bold tabular-nums">{performance.data?.attributedPaidOrders??"—"}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Attributed net sales</p><p className="text-xl font-bold tabular-nums">{performance.data?.attributedNetRevenue==null?"—":formatCurrency(performance.data.attributedNetRevenue)}</p></div>
      </div>
      <p className="text-xs text-muted-foreground">Verified units: {performance.data?.attributedPaidUnits??"—"}. Completed, paid and non-refunded orders with a matching acceptance reference only. After recorded discounts, before GST.</p>
      <h3 className="text-sm font-semibold">Most accepted pairings</h3>
      {!(performance.data?.mostAcceptedPairings||[]).some(s=>s.acceptances>0)?<p className="text-sm text-muted-foreground">No recorded acceptances yet.</p>:
        (performance.data.mostAcceptedPairings||[]).filter(s=>s.acceptances>0).slice(0,5).map(s=><div key={s.sourceItemId+":"+s.recommendedItemId} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{s.sourceItemName} + {s.recommendedItemName}</span><strong className="shrink-0">{s.acceptances} adds</strong></div>)}
    </>}
    <p className="text-xs text-muted-foreground">Cart adds are not sales. Paid attribution counts one unit per linked acceptance; unlinked historical purchases are excluded. Attributed sales are not proven incremental revenue.</p>
  </section>}
  {correction.isError&&<p role="alert" className="text-sm text-destructive">Could not save pairing correction. Please retry.</p>}
  {correction.isSuccess&&<p role="status" className="text-sm text-muted-foreground">Pairing correction saved.</p>}
  <details className="rounded-xl border bg-card p-3">
    <summary className="cursor-pointer text-sm font-semibold">Advanced settings</summary>
    <div className="mt-3 space-y-2">
      <fieldset className="space-y-2" disabled={!policy.isSuccess||updatePolicy.isPending||master.isPending}>
        <legend className="text-sm font-semibold">Recommendation mode</legend>
        <p className="text-xs text-muted-foreground">Applies only to the selected location. Changing intensity does not enable a disabled engine. Small orders are below ₹100. Complete combos are skipped in every mode.</p>
        {modeOptions.map(option=><label key={option.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm"><input type="radio" name="recommendation-mode" value={option.id} checked={mode===option.id} onChange={()=>{setDraftMode(option.id);updatePolicy.reset();}} className="mt-1 size-4 accent-primary"/><span><span className="block font-medium">{option.label}</span><span className="block text-xs text-muted-foreground">{option.description}</span></span></label>)}
        <button type="button" onClick={()=>updatePolicy.mutate(mode)} disabled={!mode||mode===preferred||updatePolicy.isPending} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{updatePolicy.isPending?"Saving…":"Save recommendation mode"}</button>
      </fieldset>
      {policy.isError&&<p role="alert" className="text-xs text-destructive">Could not load location settings. No changes have been made.</p>}
      {updatePolicy.isError&&<p role="alert" className="text-xs text-destructive">Could not save settings. Please retry.</p>}
      {updatePolicy.isSuccess&&<p role="status" className="text-xs text-muted-foreground">Recommendation mode saved for this location.</p>}
      <ProductFamilyEditor locationId={locationId} onChanged={()=>{setRequest(null);client.invalidateQueries({queryKey:["recommendation-workspace-preview",locationId]});client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});}}/>
      <FamilyRelationshipEditor locationId={locationId} onChanged={()=>{setRequest(null);client.invalidateQueries({queryKey:["recommendation-workspace-preview",locationId]});client.invalidateQueries({queryKey:["contextual-cart-suggestions",locationId]});}}/>
      <p className="text-xs text-muted-foreground">Discounts remain in Promotions.</p>
      <p className="text-xs text-muted-foreground">Active manual rules: {active}. Existing rules are optional overrides, not required for automatic family matching.</p>
      {rules.isError&&<p role="alert" className="text-xs text-destructive">Manual rules could not be loaded.</p>}
      {links.filter(l=>l.to!=="/admin/auto-suggestions").map(({to,label,description,icon:Icon})=><Link key={to} to={to} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"><Icon size={20} className="shrink-0 text-primary"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{label}</p><p className="text-xs text-muted-foreground">{description}</p></div><CaretRightIcon size={16}/></Link>)}
    </div>
  </details>
 </>;
}

const familyName=family=>family==="UNKNOWN"?"Unrecognized":String(family||"").toLowerCase().replaceAll("_"," ").replace(/^./,s=>s.toUpperCase());
function ProductFamilyEditor({locationId,onChanged}){
 const [open,setOpen]=useState(false);
 const [search,setSearch]=useState("");
 const [onlyUnknown,setOnlyUnknown]=useState(true);
 const [selected,setSelected]=useState("");
 const [draft,setDraft]=useState("");
 const client=useQueryClient();
 const key=["growth","product-families",locationId];
 const query=useQuery({queryKey:key,queryFn:()=>fetchProductFamilies(locationId),enabled:open,retry:false});
 const items=Array.isArray(query.data?.items)?query.data.items:[];
 const item=items.find(i=>String(i.itemId)===selected);
 const mutation=useMutation({
   mutationFn:()=>saveProductFamily(locationId,item.itemId,draft==="AUTO"?null:draft),
   onSuccess:saved=>{client.setQueryData(key,previous=>({...previous,items:previous.items.map(i=>i.itemId===saved.itemId?saved:i)}));setDraft(saved.overrideFamily??"AUTO");onChanged();},
 });
 const filtered=items.filter(i=>!i.combo&&(!onlyUnknown||i.effectiveFamily==="UNKNOWN"||String(i.itemId)===selected)&&i.name.toLowerCase().includes(search.toLowerCase()));
 return <details className="rounded-lg border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary className="cursor-pointer text-sm font-semibold">Correct product food family</summary>
   {open&&<div className="mt-3 space-y-3">
     <p className="text-xs text-muted-foreground">Most products are recognized automatically. Correct unusual names only when necessary. This changes food pairings, not dietary or ingredient information.</p>
     {query.isLoading&&<p role="status" className="text-sm">Loading product intelligence…</p>}
     {query.isError&&<p role="alert" className="text-sm text-destructive">Could not load product families.</p>}
     {query.isSuccess&&<>
       <p className="text-xs text-muted-foreground">{items.filter(i=>!i.combo&&i.effectiveFamily==="UNKNOWN").length} products unrecognized in this list. {query.data.truncated?"Showing the first 500 visible prepared-food products.":""}</p>
       <input aria-label="Search product families" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search products" className="w-full rounded-lg border bg-background px-3 py-2 text-sm"/>
       <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyUnknown} onChange={e=>setOnlyUnknown(e.target.checked)} className="size-4 accent-primary"/>Show unrecognized products only</label>
       <label className="block text-xs font-medium" htmlFor="family-item">Product</label>
       <select id="family-item" value={selected} disabled={mutation.isPending} onChange={e=>{const id=e.target.value;setSelected(id);setDraft(items.find(i=>String(i.itemId)===id)?.overrideFamily??"AUTO");mutation.reset();}} className="w-full rounded-lg border bg-background px-3 py-2 text-sm">
         <option value="">Choose a product</option>{filtered.map(i=><option key={i.itemId} value={String(i.itemId)}>{i.name}</option>)}
       </select>
       {item&&<><p className="text-xs text-muted-foreground">Automatic: {familyName(item.inferredFamily)} · Current: {familyName(item.effectiveFamily)}</p>
         <label className="block text-xs font-medium" htmlFor="family-choice">Food family</label>
         <select id="family-choice" value={draft} disabled={mutation.isPending} onChange={e=>{setDraft(e.target.value);mutation.reset();}} className="w-full rounded-lg border bg-background px-3 py-2 text-sm">
           <option value="AUTO">Automatic (reset)</option>{(query.data.families||[]).map(f=><option key={f} value={f}>{familyName(f)}</option>)}
         </select>
         <button type="button" disabled={mutation.isPending||draft===(item.overrideFamily??"AUTO")} onClick={()=>mutation.mutate()} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{mutation.isPending?"Saving…":"Save food family"}</button>
       </>}
       {mutation.isSuccess&&<p role="status" className="text-xs text-muted-foreground">Food family saved for this location.</p>}
       {mutation.isError&&<p role="alert" className="text-xs text-destructive">Could not save food family. Please retry.</p>}
     </>}
   </div>}
 </details>;
}

function FamilyRelationshipEditor({locationId,onChanged}){
 const [open,setOpen]=useState(false);
 const [from,setFrom]=useState("");
 const [to,setTo]=useState("");
 const [draft,setDraft]=useState(null);
 const client=useQueryClient();
 const key=["growth","family-relationships",locationId];
 const query=useQuery({queryKey:key,queryFn:()=>fetchFamilyRelationships(locationId),enabled:open,retry:false});
 const families=query.data?.families||[];
 const pairs=query.data?.relationships||[];
 const pair=pairs.find(p=>p.from===from&&p.to===to);
 const current=pair?.decision||"AUTOMATIC";
 const mode=draft??current;
 const mutation=useMutation({
   mutationFn:()=>saveFamilyRelationship(locationId,from,to,mode),
   onSuccess:saved=>{client.setQueryData(key,old=>({...old,relationships:[...old.relationships.filter(p=>p.from!==saved.from||p.to!==saved.to),...(saved.defaultAllowed||saved.decision!=="AUTOMATIC"?[saved]:[])]}));setDraft(null);onChanged();},
 });
 const choose=(a,b)=>{setFrom(a);setTo(b);setDraft(null);mutation.reset();};
 const valid=from&&to&&from!==to;
 return <details className="rounded-lg border p-3" onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary className="cursor-pointer text-sm font-semibold">Customize food-family relationships</summary>
   {open&&<div className="mt-3 space-y-3">
     <p className="text-xs text-muted-foreground">Optional location-wide corrections. A relationship applies to all products in these families, in the selected direction. Allow does not bypass stock, budget, dietary or item-level blocks.</p>
     {query.isLoading&&<p role="status" className="text-sm">Loading relationships…</p>}
     {query.isError&&<p role="alert" className="text-sm text-destructive">Could not load relationships.</p>}
     {query.isSuccess&&<>
       <fieldset disabled={mutation.isPending} className="space-y-2">
         <label htmlFor="relationship-from" className="block text-xs font-medium">When cart contains</label>
         <select id="relationship-from" value={from} onChange={e=>choose(e.target.value,to===e.target.value?"":to)} className="w-full rounded-lg border bg-background px-3 py-2 text-sm"><option value="">Choose food family</option>{families.map(f=><option key={f} value={f}>{familyName(f)}</option>)}</select>
         <label htmlFor="relationship-to" className="block text-xs font-medium">Recommend this family</label>
         <select id="relationship-to" value={to} onChange={e=>choose(from,e.target.value)} className="w-full rounded-lg border bg-background px-3 py-2 text-sm"><option value="">Choose food family</option>{families.filter(f=>f!==from).map(f=><option key={f} value={f}>{familyName(f)}</option>)}</select>
         {valid&&<>
           <p className="text-xs text-muted-foreground">Default pairing: {pair?.defaultAllowed?"Recognized":"Not defined"}</p>
           <label htmlFor="relationship-decision" className="block text-xs font-medium">Relationship preference</label>
           <select id="relationship-decision" value={mode} onChange={e=>{setDraft(e.target.value);mutation.reset();}} className="w-full rounded-lg border bg-background px-3 py-2 text-sm"><option value="AUTOMATIC">Automatic (reset)</option><option value="ALLOW">Allow pairing</option><option value="BLOCK">Block pairing</option></select>
           <button type="button" disabled={mode===current||mutation.isPending} onClick={()=>mutation.mutate()} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{mutation.isPending?"Saving…":"Save family relationship"}</button>
         </>}
       </fieldset>
       {mutation.isSuccess&&<p role="status" className="text-xs text-muted-foreground">Family relationship saved for this location.</p>}
       {mutation.isError&&<p role="alert" className="text-xs text-destructive">Could not save. Choose distinct complementary families when allowing a pairing.</p>}
       <h3 className="text-sm font-semibold">Your corrections</h3>
       {!pairs.some(p=>p.decision!=="AUTOMATIC")&&<p className="text-xs text-muted-foreground">No custom family relationships. Automatic defaults apply.</p>}
       {pairs.filter(p=>p.decision!=="AUTOMATIC").map(p=><button type="button" key={p.from+":"+p.to} disabled={mutation.isPending} onClick={()=>choose(p.from,p.to)} className="flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm"><span>{familyName(p.from)} → {familyName(p.to)}</span><span className="text-xs text-muted-foreground">{p.decision==="BLOCK"?"Blocked":"Allowed"}</span></button>)}
     </>}
   </div>}
 </details>;
}
