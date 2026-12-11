import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "@/context/LocationContext";
import { clearPendingGoogleLink, confirmSocialLocation } from "@/lib/pendingGoogleLink";
import { nearbyRows, formatDistance, matchesLocationQuery } from "@/lib/locationDiscovery";
import { LocateFixed, Check, ShieldCheck, ArrowRight, Store, Search, X } from "lucide-react";
import "../../styles/social-location-dialog.css";

export default function SocialLocationDialog({ onSelect, required = false, requested = false, onDismiss }) {
  const { user, socialIdentity } = useAuth();
  const { activeLocation } = useLocation();
  if (socialIdentity && (!socialIdentity.locationConfirmed || !activeLocation))
    return <FoodCourtChooser key={socialIdentity.ticket} provider={socialIdentity.provider} onSelect={onSelect} />;
  if (requested && !activeLocation) return <FoodCourtChooser key="ordering-location" onSelect={onSelect} onDismiss={onDismiss} />;
  if (required && !activeLocation) return <FoodCourtChooser key="required-location" onSelect={onSelect} allowLogin={!user?.token && !socialIdentity} />;
  return null;
}

function FoodCourtChooser({ provider, onSelect, allowLogin = false, onDismiss }) {
  const { availableLocations, activeLocation, isLoading, error, refetch } = useLocation();
  const [selected, setSelected] = useState(activeLocation?.id ? String(activeLocation.id) : "");
  const [origin, setOrigin] = useState(null);
  const [geoStatus, setGeoStatus] = useState("");
  const [finding, setFinding] = useState(false);
  const [search, setSearch] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const available = availableLocations.filter(l => l.active !== false);
  const nearby = origin ? nearbyRows(available, origin, "").rows : [];
  const ranked = new Map(nearby.map(row => [String(row.location.id), row]));
  const nearestId = nearby[0] ? String(nearby[0].location.id) : null;
  const locations = origin ? [...nearby.map(row => row.location), ...available.filter(l => !ranked.has(String(l.id)))] : available;
  const visible = locations.filter(l => matchesLocationQuery(l, search));
  const choice = available.find(l => String(l.id) === selected);
  const canContinue = Boolean(choice && !isLoading && !finding && !error);
  function locate() {
    setGeoStatus(""); setOrigin(null);
    if (!navigator.geolocation) { setGeoStatus("Location is unavailable on this device. Choose a food court manually."); return; }
    setFinding(true);
    navigator.geolocation.getCurrentPosition(pos => {
      if (!mounted.current) return;
      setFinding(false);
      setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setSearch("");
      setGeoStatus("Food courts with map coordinates are listed nearest first. Select one, then continue.");
    }, err => {
      if (!mounted.current) return;
      setFinding(false);
      setGeoStatus(err.code === 1 ? "Location permission is off. You can still select a food court manually." : "We couldn't find your location. Try again or select a food court manually.");
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  function proceed() {
    if (!canContinue) return;
    onSelect(choice);
    if (provider) confirmSocialLocation();
  }
  return <Dialog open={true} onOpenChange={open => { if (!open) onDismiss?.(); }}>
    <DialogContent showCloseButton={Boolean(onDismiss)} overlayClassName="bb-social-location-overlay" className="bb-social-location-dialog">
      <DialogHeader className="bb-social-location-header">
        <div className="bb-social-location-brand"><img src="/bro-logo.png" alt="Bro & Bro" />{provider && <span><Check size={14} aria-hidden="true" /> {provider === "Apple" ? "Apple" : "Google"} confirmed</span>}</div>
        <DialogTitle className="bb-social-location-title">Choose your food court</DialogTitle>
        <DialogDescription className="bb-social-location-description">{onDismiss ? "Choose a food court, then confirm the item and price in its menu before adding it." : "Select where you want to browse and order."}</DialogDescription>
      </DialogHeader>
      <div className="bb-social-location-body">
        <button type="button" disabled={finding || isLoading} onClick={locate} className="bb-social-location-gps">
          <LocateFixed size={19} aria-hidden="true" /><span><strong>{finding ? "Finding your location…" : "Use current location"}</strong><small>Sort food courts by distance</small></span><ArrowRight size={17} aria-hidden="true"/>
        </button>
        {geoStatus && <p role="status" className="bb-social-location-status">{origin && !nearby.length ? "No food courts have map coordinates yet. Choose one manually." : geoStatus}</p>}
        {available.length > 5 && <div className="bb-social-location-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Search food courts" placeholder="Search food courts" value={search} onChange={e => setSearch(e.target.value)}/>{search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><X size={16}/></button>}</div>}
        <div className="bb-social-location-list-heading"><span>{origin && nearby.length ? "Nearest food courts" : "Available food courts"}</span><span>{visible.length}</span></div>
        {isLoading ? <p role="status" className="bb-social-location-status">Loading food courts…</p> : error ? <div role="alert" className="bb-social-location-status">Unable to load food courts. <button type="button" onClick={() => refetch?.()}>Try again</button></div> : visible.length === 0 ? <p role="status" className="bb-social-location-status">{search ? "No matching food courts." : "No food courts are available."}</p> : <div role="group" aria-label="Food courts" className="bb-social-location-list">
          {visible.map(l => {
            const id = String(l.id);
            const isSelected = id === selected;
            const distance = ranked.get(id)?.distanceKm;
            return <button type="button" key={id} aria-pressed={isSelected} onClick={() => setSelected(id)} className="bb-social-location-option">
              <span className="bb-social-location-icon"><Store size={20} aria-hidden="true"/></span>
              <span className="bb-social-location-option-copy"><strong>{l.name || l.title}</strong>{distance != null && <small>{formatDistance(distance)} away{id === nearestId ? " · Nearest" : ""}</small>}{origin && distance == null && <small>Distance unavailable</small>}</span>
              <span className="bb-social-location-radio" aria-hidden="true">{isSelected && <Check size={15}/>}</span>
            </button>;
          })}
        </div>}
      </div>
      <div className="bb-social-location-footer">
        <button type="button" disabled={!canContinue} onClick={proceed} className="bb-social-location-continue"><span>{choice ? "Continue to menu" : "Select a food court"}</span><ArrowRight size={19} aria-hidden="true"/></button>
        {onDismiss && <button type="button" onClick={onDismiss} className="bb-social-location-signout">Keep browsing</button>}
        {choice && <p className="bb-social-location-selection" aria-live="polite">Selected: {choice.name || choice.title}</p>}
        {allowLogin && <Link to="/login" className="bb-social-location-signout">Login</Link>}
        {provider && <><div className="bb-social-location-note"><ShieldCheck size={17} aria-hidden="true"/><span>Verify your WhatsApp number at your first checkout.</span></div>
        <button type="button" onClick={clearPendingGoogleLink} className="bb-social-location-signout">Sign out</button></>}
      </div>
    </DialogContent>
  </Dialog>;
}
