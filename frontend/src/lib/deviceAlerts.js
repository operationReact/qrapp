import { apiClient } from "@/services";

const path = "/api/admin/alerts", OFF = "device-alerts-off";
const remember = off => { try { if (off) localStorage.setItem(OFF, "1"); else localStorage.removeItem(OFF); } catch { /* Private windows keep nothing. */ } };
const turnedOff = () => { try { return localStorage.getItem(OFF) === "1"; } catch { return false; } };
const bytes = key => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), letter => letter.charCodeAt(0));

/** Can this device show alerts? "install": an iPhone shows them only from the Home Screen. */
export function alertSupport(scope = window) {
  const { navigator } = scope, apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || Boolean(scope.matchMedia?.("(display-mode: standalone)").matches);
  if (apple && !installed) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in scope) || !("Notification" in scope)) return "none";
  return scope.Notification.permission === "denied" ? "blocked" : "ready";
}
/** The service worker that receives alerts. It isn't there in development or while the page is still loading. */
const worker = async () => Promise.race([navigator.serviceWorker.ready, new Promise((_, fail) => setTimeout(() => fail(new Error("not ready")), 10_000))]);

async function register() {
  const [ready, { data }] = await Promise.all([worker(), apiClient.get(`${path}/key`)]);
  const device = await ready.pushManager.getSubscription() || await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data.key) });
  await apiClient.post(`${path}/on`, device.toJSON());
}
/** Asks for permission, so call it straight from a tap. Returns "on" or "blocked". */
export async function turnAlertsOn() {
  if (await Notification.requestPermission() !== "granted") return Notification.permission === "denied" ? "blocked" : "off";
  await register();
  remember(false);
  return "on";
}
export async function turnAlertsOff() {
  const device = await (await worker()).pushManager.getSubscription();
  if (device) { await apiClient.post(`${path}/off`, device.toJSON()); await device.unsubscribe(); }
  remember(true);
  return "off";
}
/** Are they on here? A device that already allowed them is signed up again after a new sign-in. */
export async function alertsOn() {
  if (alertSupport() !== "ready" || Notification.permission !== "granted" || turnedOff()) return "off";
  await register();
  return "on";
}
/** Signed out: this device must not show that person's alerts any more. The server forgets it at the next one. */
export async function forgetDevice() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window) || Notification.permission !== "granted") return;
  const ready = await navigator.serviceWorker.getRegistration();
  await (await ready?.pushManager?.getSubscription())?.unsubscribe();
}
