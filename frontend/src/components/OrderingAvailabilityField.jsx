import { ORDERING_MODES } from "@/lib/orderingAvailability";
export default function OrderingAvailabilityField({value,onChange,retail=false}){
 return <fieldset className="grid gap-2 rounded-xl border p-3"><legend className="px-1 text-sm font-semibold">Ordering availability</legend>
 {retail?<p className="text-sm text-muted-foreground">Retail products are regular orders only.</p>:ORDERING_MODES.map(mode=><label key={mode.value} className={"flex items-center gap-3 rounded-lg border p-3 cursor-pointer "+(value===mode.value?"border-primary bg-primary/5":"")}><input type="radio" name="orderingAvailability" value={mode.value} checked={value===mode.value} onChange={()=>onChange(mode.value)} className="accent-primary"/><span><span className="block text-sm font-semibold">{mode.label}</span><span className="block text-xs text-muted-foreground">{mode.description}</span></span></label>)}
 </fieldset>
}
