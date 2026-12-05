const partnerLogoByCode = {
  URBANWRK: "/assets/partners/urban-work-logo.png",
};

export function isUrbanWrkCode(code) {
  return /^URBANWRK(?:-[A-F0-9]{20})?$/i.test(String(code || ""));
}

export function getPartnerLogoUrl(partner) {
  const uploaded = partner?.logoUrl;
  if (typeof uploaded === "string" && uploaded.includes("/locations/partner-logos/")) return uploaded;
  return (isUrbanWrkCode(partner?.partnerCode) ? partnerLogoByCode.URBANWRK : null) || uploaded || null;
}

export function getPartnerDisplayName(partner) {
  if (isUrbanWrkCode(partner?.partnerCode)) return "UrbanWrk";
  return partner?.displayName || "Partner";
}

export function getPartnerGreeting(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(date));

  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function getTimeUntilNextGreetingBoundary(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const currentMinutes = values.hour * 60 + values.minute;
  const nextBoundaryMinutes = currentMinutes < 12 * 60
    ? 12 * 60
    : currentMinutes < 17 * 60 ? 17 * 60 : 24 * 60;
  const delay = ((nextBoundaryMinutes - currentMinutes) * 60 - values.second) * 1000 - date.getMilliseconds();
  return Math.max(delay, 1000);
}

/** Compatibility fallback while a new frontend is deployed before the API. */
export function getPartnerReference(partner) {
  if (typeof partner?.partnerReference === "string" && /^PRT-\d{4,}$/.test(partner.partnerReference)) return partner.partnerReference;
  const id = String(partner?.id ?? "");
  return /^\d+$/.test(id) ? "PRT-" + id.padStart(4, "0") : "—";
}
export function hasDistinctPartnerLegalName(partner) {
  const normalize = value => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  return Boolean(normalize(partner?.legalName)) && normalize(partner.legalName) !== normalize(partner.displayName);
}

export function normalizePartnerPhone(raw) {
  const match=String(raw??"").trim().replace(/[\s()-]/g,"").match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  return match ? "+91"+match[1] : null;
}
export function rememberPartnerCredential(previous,partnerId,data) {
  const phone=normalizePartnerPhone(data?.phone);
  if(!phone||!data?.temporaryPassword)return previous;
  return {...previous,[partnerId]:{...previous[partnerId],[phone]:{phone,temporaryPassword:data.temporaryPassword}}};
}
export function forgetPartnerCredential(previous,partnerId,phone) {
  const key=normalizePartnerPhone(phone);
  if(!key||!previous[partnerId]?.[key])return previous;
  const next={...previous[partnerId]};delete next[key];
  return {...previous,[partnerId]:next};
}
