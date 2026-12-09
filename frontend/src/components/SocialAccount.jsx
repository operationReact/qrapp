import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "@/context/LocationContext";
import { clearPendingGoogleLink } from "@/lib/pendingGoogleLink";
import { Button } from "@/components/ui/button";
import { MapPin, ShieldCheck, LogOut, UserRound, ChevronRight } from "lucide-react";

export default function SocialAccount({ onNavigate = () => {} }) {
  const { socialIdentity } = useAuth();
  const { activeLocation } = useLocation();
  const navigate = useNavigate();
  if (!socialIdentity) return null;
  const name = socialIdentity.name || "Customer";
  function go(to, state) { onNavigate(); navigate({to,state}); }
  return <div className="space-y-3 px-4 pb-4">
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#fff0f1] font-bold text-[#c51e30]">{name==="Customer"?<UserRound size={22}/>:name.trim().slice(0,2).toUpperCase()}</div>
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{name}</p><p className="text-sm text-muted-foreground">Signed in with {socialIdentity.provider}</p></div>
      <ShieldCheck size={20} className="shrink-0 text-green-600" aria-label="Social identity verified"/>
    </div>
    <div className="flex items-center gap-2 rounded-xl border p-3"><MapPin size={19} className="shrink-0 text-[#c51e30]"/><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">Food court</p><p className="font-medium">{activeLocation?.name || activeLocation?.title || "Not selected"}</p></div></div>
    <div className="rounded-xl border p-3 space-y-2"><p className="font-semibold">Complete your profile</p><p className="text-sm text-muted-foreground">Choose your company and verify your WhatsApp number before your first order. You can do this at checkout.</p>
      <Button type="button" onClick={()=>go("/login",{from:"/profile",verifySocial:true})} className="w-full bg-[#fb2c37] font-semibold text-white hover:bg-[#e12632]">Complete profile <ChevronRight size={16}/></Button>
    </div>
    <button type="button" onClick={()=>go("/help-support")} className="flex min-h-11 w-full items-center justify-between rounded-lg border px-3 text-sm">Help &amp; support <ChevronRight size={16}/></button>
    <button type="button" onClick={()=>{clearPendingGoogleLink();go("/login");}} className="flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 text-sm font-medium text-[#c51e30]"><LogOut size={17}/> Sign out</button>
  </div>;
}
