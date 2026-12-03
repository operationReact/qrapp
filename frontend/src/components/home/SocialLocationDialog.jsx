import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "@/context/LocationContext";
import { clearPendingGoogleLink, confirmSocialLocation } from "@/lib/pendingGoogleLink";
import { nearbyRows, formatDistance } from "@/lib/locationDiscovery";
import { MapPin, LocateFixed, Check, ShieldCheck } from "lucide-react";

export default function SocialLocationDialog({ onSelect }) {
  const { socialIdentity } = useAuth();
  const { availableLocations, activeLocation, isLoading, error, refetch } = useLocation();
  const [selected,setSelected] = useState(activeLocation?.id ? String(activeLocation.id) : "");
  const [origin,setOrigin] = useState(null);
  const [geoStatus,setGeoStatus] = useState("");
  const [finding,setFinding] = useState(false);
  const nearby = origin ? nearbyRows(availableLocations,origin,"").rows : [];
  const ranked = new Map(nearby.map(row=>[String(row.location.id),row]));
  const locations = origin ? [...nearby.map(row=>row.location),...availableLocations.filter(l=>!ranked.has(String(l.id)))] : availableLocations;
  const choice = locations.find(l=>String(l.id)===selected);
  if (!socialIdentity || (socialIdentity.locationConfirmed && activeLocation)) return null;
  function locate() {
    setGeoStatus("");setOrigin(null);
    if (!navigator.geolocation) {setGeoStatus("Location is unavailable on this device. Choose a food court below.");return;}
    setFinding(true);
    navigator.geolocation.getCurrentPosition(pos=>{
      setFinding(false);setOrigin({lat:pos.coords.latitude,lng:pos.coords.longitude});
      const nearest=nearbyRows(availableLocations,{lat:pos.coords.latitude,lng:pos.coords.longitude},"").rows[0];
      if (nearest) {setSelected(String(nearest.location.id));setGeoStatus("Nearest food court suggested. Confirm your choice below.");}
      else setGeoStatus("No food courts have map coordinates yet. Choose a food court below.");
    },err=>{setFinding(false);setGeoStatus(err.code===1?"Turn on location services and allow location access in your browser or app settings, or select a food court below.":"Unable to find your location. Try again or select a food court below.");},{enableHighAccuracy:false,timeout:10000,maximumAge:60000});
  }
  return <Dialog open={true} onOpenChange={()=>{}}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] gap-3 overflow-y-auto rounded-2xl p-4 sm:p-6">
      <DialogHeader><div className="mb-1 grid size-10 place-items-center rounded-xl bg-[#fff0f1] text-[#c51e30]"><MapPin size={23}/></div><DialogTitle className="text-xl font-bold leading-tight">Choose your food court</DialogTitle><DialogDescription>Where would you like to order from?</DialogDescription></DialogHeader>
      <button type="button" disabled={finding || isLoading} onClick={locate} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#fb2c37] px-3 text-sm font-semibold text-[#c51e30] disabled:opacity-50"><LocateFixed size={18}/>{finding?"Finding your location…":"Use current location"}</button>
      {geoStatus && <p role="status" className="text-xs leading-relaxed text-muted-foreground">{geoStatus}</p>}
      <p className="text-xs font-semibold text-muted-foreground">AVAILABLE FOOD COURTS</p>
      {isLoading?<p role="status" className="text-sm">Loading food courts…</p>:error?<button type="button" onClick={()=>refetch?.()} className="text-sm underline">Unable to load food courts. Try again.</button>:locations.length===0?<p className="text-sm text-muted-foreground">No food courts are available.</p>:<div role="group" aria-label="Food courts" className="grid gap-2">
        {locations.map(l=><button type="button" key={l.id} aria-pressed={String(l.id)===selected} onClick={()=>setSelected(String(l.id))} className={"flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm "+(String(l.id)===selected?"border-[#fb2c37] bg-[#fff0f1]":"bg-card")}>
          <MapPin size={17} className="shrink-0 text-[#c51e30]"/><span className="flex-1 font-medium">{l.name || l.title}{ranked.has(String(l.id))&&<small className="block text-muted-foreground">{formatDistance(ranked.get(String(l.id)).distanceKm)} away</small>}</span>{String(l.id)===selected&&<Check size={18} className="text-[#c51e30]"/>}
        </button>)}
      </div>}
      <button type="button" disabled={!choice || isLoading || !!error} onClick={()=>{if(choice){onSelect(choice);confirmSocialLocation();}}} className="min-h-11 rounded-xl bg-[#fb2c37] px-3 font-semibold text-white disabled:bg-muted disabled:text-muted-foreground">Explore menu</button>
      <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><ShieldCheck size={16} className="shrink-0"/> You'll verify your WhatsApp number during your first checkout.</div>
      <button type="button" onClick={clearPendingGoogleLink} className="min-h-8 text-xs text-muted-foreground underline">Sign out</button>
    </DialogContent>
  </Dialog>;
}
