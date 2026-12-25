/** The iPhone app is for customers only. Staff, suppliers and partners sign in on the website. */
export function isCustomerOnlyApp(win = globalThis.window) {
  return win?.Capacitor?.getPlatform?.() === "ios";
}
/**
 * Customer photo sharing (Wall of Happiness) is on the website and Android, not in the iPhone app.
 * To add it to the iPhone app, change this in an app update and describe it in the App Review notes.
 */
export function hasPhotoSharing(win = globalThis.window) {
  return !isCustomerOnlyApp(win);
}
export const BUSINESS_ACCOUNT_MESSAGE = "This is a business account. Please sign in at broandbro.in in your browser.";
