import FastImage from "@/components/shared/FastImage";
import {useState} from "react";
import "@/styles/combo-drawer.css";
import {useQuery} from "@tanstack/react-query";
import {publicCombosOptions} from "@/query/options/combos";
import {Drawer,DrawerContent,DrawerHeader,DrawerTitle,DrawerDescription,DrawerClose} from "@/components/ui/drawer";
import {BowlFoodIcon,XIcon,CaretDownIcon} from "@phosphor-icons/react";
import {baseURL} from "@/services";
import {useCart} from "@/context/CartContext";
import {useLocation} from "@/context/LocationContext";
import QuantitySelector from "@/components/QuantitySelector";
import {Button} from "@/components/ui/button";
const money=n=>Number(n).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});
const ready=c=>Number.isSafeInteger(Number(c.sellableMenuItemId))&&Number(c.sellableMenuItemId)>0&&c.availabilityStatus==="AVAILABLE"&&Number(c.comboPrice)>0;
function imageSrc(url){return url?(url.startsWith("http")?url:baseURL+url):null;}
function ComboCard({combo}){
 const {cart,addItem,decreaseItem}=useCart();const [expanded,setExpanded]=useState(false),[failed,setFailed]=useState(false);
 const id=Number(combo.sellableMenuItemId),item={id,name:combo.comboName,price:Number(combo.comboPrice),imageUrl:combo.thumbnailUrl??null,locationId:combo.locationId,description:combo.itemNames?.join(", ")??"",isVeg:combo.comboType==="VEG"};
 const qty=ready(combo)?cart.filter(i=>Number(i.id)===id&&!i.addonOptions?.length).reduce((s,i)=>s+i.quantity,0):0;
 const original=Number(combo.originalPrice),price=Number(combo.comboPrice),saving=original>price?original-price:0,img=imageSrc(combo.thumbnailUrl);
 return <article className="overflow-hidden rounded-2xl border border-black/10 bg-white flex flex-col min-w-0" data-testid="curated-combo-card">
 <div className="relative aspect-[16/10] bg-[#f4f2ec]">{img&&!failed?<FastImage src={img} alt="" onError={()=>setFailed(true)} className="h-full w-full object-cover" loading="lazy"/>:<div className="grid place-items-center h-full text-[#8c8b79]"><BowlFoodIcon size={38} weight="thin"/></div>}{combo.comboType==="VEG"&&<span aria-label="Vegetarian" className="absolute left-2 top-2 rounded border border-green-700 bg-white p-1"><span className="block size-2 rounded-full bg-green-700"/></span>}{saving>0&&ready(combo)&&<span className="absolute bottom-2 left-2 rounded-md bg-[#14563e] px-2 py-1 text-[10px] font-semibold text-white">Save {money(saving)}</span>}</div>
 <div className="flex flex-1 flex-col gap-2 p-3"><h3 className="text-sm font-bold leading-snug break-words">{combo.comboName}</h3><p className="text-xs leading-snug text-zinc-600 break-words">{combo.itemNames?.join(" · ")}</p>{combo.description&&<p className="text-xs text-zinc-500">{combo.description}</p>}
 {combo.items?.length>0&&<><button type="button" className="flex items-center gap-1 self-start text-xs font-medium text-[#14563e]" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>What's included <CaretDownIcon size={12}/></button>{expanded&&<ul className="space-y-1 text-xs text-zinc-600">{combo.items.map(i=><li key={i.menuItemId}>{i.quantity} × {i.name}</li>)}</ul>}</>}
 <div className="mt-auto flex flex-wrap justify-between items-center gap-2 pt-1"><div><strong className="text-base tabular-nums">{money(price)}</strong>{saving>0&&ready(combo)&&<span className="ml-1 text-xs text-zinc-500 line-through">{money(original)}</span>}</div>{ready(combo)?<QuantitySelector compact qty={qty} onAdd={()=>addItem(item)} onRemove={()=>decreaseItem({...item,lineKey:String(id)})}/>:<span className="text-xs text-zinc-500">Unavailable</span>}</div></div></article>;
}
export default function CombosDrawer({open,onOpenChange}){
 const {activeLocationId}=useLocation(),[filter,setFilter]=useState("all");
 const q=useQuery({...publicCombosOptions(activeLocationId),enabled:open&&!!activeLocationId,refetchOnMount:"always"});
 const combos=Array.isArray(q.data)?q.data:[],available=combos.filter(ready),min=available.length?Math.min(...available.map(c=>Number(c.comboPrice))):null,filtered=combos.filter(c=>filter==="all"||c.comboType==="VEG");
 const close=()=>{setFilter("all");onOpenChange(false);};
 const loaded=Boolean(activeLocationId)&&!q.isLoading&&!q.isError;
 const empty=loaded&&combos.length===0;
 return <Drawer open={open} onOpenChange={v=>{if(!v)setFilter("all");onOpenChange(v);}}><DrawerContent className="bb-combos-drawer max-h-[90dvh] md:max-w-2xl md:mx-auto" style={{backgroundColor:"#fcfbf8",color:"#18181b",backdropFilter:"none"}}>
 <DrawerHeader className="bb-combos-heading relative"><DrawerTitle className="bb-combos-title">Combo Deals</DrawerTitle><DrawerDescription className="bb-combos-subtitle">{empty?"Great meals are worth the wait.":<>Complete meals, priced together.{min!=null?" From "+money(min):""}</>}</DrawerDescription><DrawerClose asChild><Button variant="ghost" size="icon" className="bb-combos-close absolute right-3 top-3" aria-label="Close combo deals"><XIcon/></Button></DrawerClose></DrawerHeader>
 {loaded&&combos.length>0&&<div className="bb-combos-filters" role="group" aria-label="Filter combo deals">{[["all","All combos"],["veg","Veg only"]].map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} className="bb-combos-filter" onClick={()=>setFilter(id)}>{label}</button>)}</div>}
 <div className="no-scrollbar flex-1 min-h-0 overflow-y-auto px-4 pb-5">{!activeLocationId?<div className="bb-combos-empty"><p className="text-sm">Choose your food court to see available combos.</p><button className="bb-combos-action" onClick={close}>Back to menu</button></div>:q.isLoading?<div className="grid grid-cols-2 gap-3"> {[1,2,3,4].map(i=><div key={i} className="h-48 rounded-2xl bg-zinc-100 animate-pulse"/>)}</div>:q.isError?<div className="bb-combos-empty"><h3>Could not load combos</h3><p>Please try again.</p><button className="bb-combos-action" onClick={()=>q.refetch()}>Try again</button></div>:empty?<div className="bb-combos-empty" data-testid="combo-location-empty"><div className="bb-combos-empty-art" aria-hidden="true"><img src="/premium-artwork/combo-golden-meal.webp" alt=""/><img src="/premium-artwork/combo-golden-lid.webp" alt=""/></div><h3>No combos at this food court yet</h3><p>Explore the regular menu while new combo deals are being prepared.</p><button className="bb-combos-action" onClick={close}>Explore menu</button></div>:filtered.length===0?<div className="bb-combos-empty"><BowlFoodIcon size={36} weight="thin" aria-hidden="true"/><h3>No vegetarian combos right now</h3><p>Browse all available combo deals instead.</p><button className="bb-combos-action" onClick={()=>setFilter("all")}>Show all combos</button></div>:<div className="grid grid-cols-2 gap-3">{filtered.map(c=><ComboCard key={c.id} combo={c}/>)}</div>}</div>
 </DrawerContent></Drawer>;
}
