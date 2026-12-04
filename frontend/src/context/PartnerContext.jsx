import { createContext, useContext, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPartnerPortal } from "@/services/partner-portal-service";
import { useAuth } from "@/context/AuthContext";

const PartnerContext = createContext(null);

export function PartnerProvider({ children }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["partner-portal-me", user?.token],
    queryFn: getPartnerPortal,
    enabled: Boolean(user?.token),
    retry: false,
  });
  const locations = useMemo(() => query.data?.locations || [], [query.data?.locations]);
  const primary = locations.find((location) => location.relationshipType === "PRIMARY");
  const [stored, setStored] = useState("");
  const selectedLocationId = locations.some((location) => String(location.locationId) === stored)
    ? Number(stored) : (primary?.locationId || locations[0]?.locationId || null);
  const [analyticsScope,setAnalyticsScope]=useState(null);
  const [analyticsPreset,setAnalyticsPreset]=useState("last7");
  const [analyticsCustom,setAnalyticsCustom]=useState(null);
  const analyticsLocationId=locations.length===1?String(locations[0].locationId):analyticsScope===""?"":locations.some(l=>String(l.locationId)===analyticsScope)?analyticsScope:String(selectedLocationId??"");
  const value = useMemo(() => ({
    ...query, portal: query.data, locations, selectedLocationId,
    analyticsLocationId, analyticsPreset, setAnalyticsPreset, analyticsCustom, setAnalyticsCustom,
    setSelectedLocationId: (id) => { setStored(String(id)); setAnalyticsScope(String(id)); },
    setAnalyticsLocationId: (id) => { setAnalyticsScope(String(id)); if(id) setStored(String(id)); },
  }), [query, locations, selectedLocationId, analyticsLocationId, analyticsPreset, analyticsCustom]);
  return <PartnerContext.Provider value={value}>{children}</PartnerContext.Provider>;
}

export function usePartner() { return useContext(PartnerContext); }
