import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPartnerDisplayName } from "@/lib/partnerBranding";
import { getPartnerLogoFile, savePartnerArt } from "@/services/partner-service";

/** Loaded only when a picture is needed, so the animation maker stays out of the first download. */
const film = () => import("@/lib/partnerFilm");
const logoFile = async partner => {
  if (partner.storedLogoUrl?.includes("/locations/partner-logos/")) return getPartnerLogoFile(partner.id);
  if (!partner.logoUrl) return null;
  const response = await fetch(partner.logoUrl);
  if (!response.ok) throw new Error("logo");
  return response.blob();
};

/** The partner's colours for the picture, and a way to make their email animations before something is sent. */
export function usePartnerArt(partner) {
  const name = getPartnerDisplayName(partner), [progress, setProgress] = useState(null);
  const load = async () => {
    const { themeFrom } = await film();
    // A logo that can't be read never stops an email: the building carries their name instead.
    return themeFrom(await logoFile(partner).catch(() => null), name).catch(() => themeFrom(null, name));
  };
  const theme = useQuery({ queryKey: ["partner", partner.id, "theme", partner.storedLogoUrl || partner.logoUrl || "", name], queryFn: load, staleTime: Infinity, retry: false });
  /** Resolves to false when the email will have the plain picture. */
  const prepare = async art => {
    const { drawFilms, madeFrom } = await film(), key = madeFrom(partner);
    if (art?.madeFrom === key) return true;
    setProgress(0);
    try {
      const colours = theme.data || await load();
      await savePartnerArt(partner.id, { madeFrom: key, theme: colours, films: await drawFilms(colours, value => setProgress(Math.min(99, Math.round(value * 100)))) });
      return true;
    } catch { return Boolean(art); } finally { setProgress(null); }
  };
  return { theme: theme.data || { name }, progress, prepare, hasLogo: Boolean(partner.logoUrl) };
}
