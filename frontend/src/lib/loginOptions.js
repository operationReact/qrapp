/** The iPhone app is for customers only. Staff, suppliers and partners sign in on the website. */
export function isCustomerOnlyApp(win = globalThis.window) {
  return win?.Capacitor?.getPlatform?.() === "ios";
}
export const BUSINESS_ACCOUNT_MESSAGE = "This is a business account. Please sign in at broandbro.in in your browser.";
