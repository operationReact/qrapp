// Tab-local explicit demo mode. Never store metrics or credentials here.
const KEY = "bb-partner-hightech-demo";
export function isPartnerDemoMode() {
  try { return sessionStorage.getItem(KEY) === "hightech"; } catch { return false; }
}
export function clearPartnerDemoMode() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
export function switchPartnerDemoMode(enabled) {
  try {
    if (enabled) sessionStorage.setItem(KEY, "hightech");
    else sessionStorage.removeItem(KEY);
  } catch { return false; }
  // Full route reset discards all live/demo query caches and in-flight UI state.
  window.location.assign("/partner");
  return true;
}
