// A provider-issued, short-lived link ticket is NOT a customer access token.
export const SOCIAL_LINK_TTL_MS = 60 * 60 * 1000;
const KEY = "bb-social-link-v1";
const listeners = new Set();
let timer;
function restore() {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (typeof value?.ticket === "string" && value.ticket && Number.isFinite(value.expiresAt) && value.expiresAt > Date.now() && value.expiresAt <= Date.now()+SOCIAL_LINK_TTL_MS)
      return {ticket:value.ticket, name:typeof value.name==="string"?value.name:"", provider:value.provider==="Apple"?"Apple":"Google", expiresAt:value.expiresAt, locationConfirmed:value.locationConfirmed===true};
    sessionStorage.removeItem(KEY);
  } catch {}
  return null;
}
let pending = restore();
// In-memory only: never add an unverified phone number to storage or the link ticket.
let registrationPhoneDraft = "";
export function setSocialRegistrationPhone(value) { registrationPhoneDraft = getPendingGoogleLink() ? String(value ?? "").replace(/\D/g, "").slice(0,10) : ""; }
export function getSocialRegistrationPhone() { return getPendingGoogleLink() ? registrationPhoneDraft : ""; }
function persist() {
  try { if (pending) sessionStorage.setItem(KEY, JSON.stringify(pending)); else sessionStorage.removeItem(KEY); } catch {}
  if (typeof window !== "undefined") {
    window.clearTimeout(timer);
    if (pending) timer=window.setTimeout(clearPendingGoogleLink, Math.max(0,pending.expiresAt-Date.now()));
  }
  listeners.forEach(fn=>fn());
}
export const subscribePendingGoogleLink = fn => {listeners.add(fn);return ()=>listeners.delete(fn);};
export function rememberGoogleLink(value) {
  registrationPhoneDraft = "";
  pending = value?.ticket ? {ticket:value.ticket,name:value.name || "",provider:value.provider==="Apple"?"Apple":"Google",expiresAt:Date.now()+SOCIAL_LINK_TTL_MS,locationConfirmed:false} : null;
  persist();
}
export function getPendingGoogleLink() {
  return pending && pending.expiresAt > Date.now() ? pending : null;
}
export function confirmSocialLocation() {
  if (!getPendingGoogleLink()) return;
  pending={...pending,locationConfirmed:true};
  persist();
}
export function clearPendingGoogleLink() { registrationPhoneDraft=""; pending=null; persist(); }
if (pending && typeof window !== "undefined") persist();
