import { useState } from "react";
import PropTypes from "prop-types";
import { BuildingsIcon } from "@phosphor-icons/react";
import { getPartnerDisplayName, getPartnerLogoUrl } from "@/lib/partnerBranding";

/** The uploaded logo, then the built-in one, then a plain mark. */
export function PartnerLogo({ partner, preview }) {
  const [failed, setFailed] = useState([]);
  const src = [preview, getPartnerLogoUrl(partner), getPartnerLogoUrl({ ...partner, logoUrl: null })].find(url => url && !failed.includes(url));
  return src ? <img key={src} src={src} alt={`${getPartnerDisplayName(partner)} logo`} className="pa-logo" onError={() => setFailed(old => [...old, src])} /> : <span className="pa-logo kh-mark" aria-hidden="true"><BuildingsIcon /></span>;
}
PartnerLogo.propTypes = { partner: PropTypes.object, preview: PropTypes.string };
