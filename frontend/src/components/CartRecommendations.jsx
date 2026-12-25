import FastImage from "@/components/shared/FastImage";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SparkleIcon, PlusIcon } from "@phosphor-icons/react";
import { X } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useLocation } from "@/context/LocationContext";
import { getCartSuggestions, trackRecommendationInteraction } from "@/services/recommendation-service";
import { baseURL } from "@/services";
import { formatCurrency } from "@/lib/utils";
import { productArtwork } from "@/lib/storefrontExperience";
import { artworkDataUri } from "@/lib/storefrontArtwork";

function Thumbnail({ item }) {
  const [failed, setFailed] = useState(false);
  const url = item.imageUrl && !failed ? (item.imageUrl.startsWith("http") ? item.imageUrl : baseURL + item.imageUrl) : null;
  const art = !url ? artworkDataUri(productArtwork({name:item.itemName})) : null;
  if (!url && !art) return null;
  return <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-stone-100">
    <FastImage sizes="64px" src={url || art} alt={url ? item.itemName : "Representative artwork"} className="size-full object-cover" onError={()=>setFailed(true)}/>
    {!url && <span className="absolute bottom-0 right-0 bg-white/90 px-1 text-[8px]">ART</span>}
  </div>;
}
export default function CartRecommendations({ open=true }) {
  const { cart, addItem, recommendationDone, finishRecommendations } = useCart();
  const { activeLocationId } = useLocation();
  const views = useRef(new Set());
  useEffect(()=>{if(!cart.length)views.current.clear();},[cart.length]);
  const ids=cart.map(i=>Number(i.id));
  const total=cart.reduce((sum,i)=>sum+Number(i.price)*Number(i.quantity),0);
  const key=cart.map(i=>i.id+":"+i.quantity+":"+i.price).sort().join(",");
  const enabled=open && !!activeLocationId && cart.length>0 && !recommendationDone
    && cart.every(i=>!i.locationId || String(i.locationId)===String(activeLocationId))
    && ids.every(Number.isSafeInteger)
    && !cart.some(i=>i.recommendationCatalogOnly || /\b(combos?|thalis?|meal deals?|meal boxes?)\b/i.test(i.name||""));
  const {data,isFetching,isError} = useQuery({
    queryKey:["contextual-cart-suggestions",activeLocationId,key],
    queryFn:()=>getCartSuggestions({cartItemIds:ids,cartTotal:total,maxResults:2,locationId:activeLocationId}),
    enabled,staleTime:0,refetchOnMount:"always",refetchOnWindowFocus:true,refetchInterval:15000,
  });
  // Defensive client filter for older API releases and duplicate/stale lines.
  const suggestions=(enabled && !isFetching && !isError ? data?.suggestions||[] : []).filter(s=>s.reason && !ids.includes(Number(s.itemId)) && Number(s.price)>0).slice(0,2);
  function track(s,type,reference) {
    if(!s.sourceItemId) return;
    trackRecommendationInteraction({restaurantId:activeLocationId,sourceItemId:s.sourceItemId,recommendedItemId:s.itemId,ruleId:s.ruleId, resolvedBy:s.source,interactionType:type,sessionId:reference?"rec-v1:"+reference:undefined}).catch(()=>{});
  }
  useEffect(()=>{
    for(const s of suggestions){
      const k=activeLocationId+":"+s.sourceItemId+":"+s.itemId;
      if(!views.current.has(k)){views.current.add(k);track(s,"VIEWED");}
    }
  },[suggestions,activeLocationId]);
  if(!suggestions.length)return null;
  return <section className="border-t px-4 py-3" aria-label="Suggested with your order">
    <div className="flex items-center justify-between gap-2 pb-1">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><SparkleIcon size={16} className="text-orange-500"/> Goes well with your order</h3>
      <button type="button" className="grid size-9 place-items-center rounded-lg text-muted-foreground" aria-label="Dismiss recommendations" onClick={()=>{suggestions.forEach(s=>track(s,"REJECTED"));finishRecommendations();}}><X size={16}/></button>
    </div>
    <div className="divide-y divide-stone-100">
      {suggestions.map(s=><div key={s.itemId} className="flex items-center gap-3 py-2">
        <Thumbnail key={s.itemId+":"+s.imageUrl} item={s}/>
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-snug">{s.itemName}</p><p className="text-xs text-muted-foreground">{formatCurrency(s.price)}</p>{s.source==="FAMILY"&&<p className="text-[11px] leading-snug text-muted-foreground">{s.reason}</p>}</div>
        <button type="button" className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-primary/30 px-3 text-sm font-semibold text-primary" aria-label={"Add "+s.itemName} onClick={()=>{
          const reference=s.sourceItemId?globalThis.crypto?.randomUUID?.():undefined;
          const result=addItem({id:s.itemId,name:s.itemName,imageUrl:s.imageUrl,price:Number(s.price),isVeg:s.isVeg,productType:s.productType,locationId:activeLocationId,recommendationReference:reference});
          if(result?.ok){track(s,"ACCEPTED",reference);finishRecommendations();}
        }}><PlusIcon size={14}/> Add</button>
      </div>)}
    </div>
  </section>;
}
