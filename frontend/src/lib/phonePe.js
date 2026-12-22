// PhonePe Standard Checkout: the customer leaves for PhonePe's page and comes back to /payment-return.
// The cart is kept until the server confirms the payment, so a failed attempt loses nothing.

const KEY = "bb-phonepe-checkout";

/** The iOS app shell cannot bring customers back into the app from PhonePe's page yet. */
export function canUsePhonePe(win = globalThis.window) {
  return !win?.Capacitor?.isNativePlatform?.();
}

/** Only ever leave for PhonePe itself, whatever the response says. */
export function isPhonePeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "phonepe.com" || url.hostname.endsWith(".phonepe.com"));
  } catch {
    return false;
  }
}

/** Remembers what was being paid for, then opens PhonePe. */
export function openPhonePe(payment, details = {}, win = globalThis.window) {
  if (!payment?.reference || !isPhonePeUrl(payment.redirectUrl)) {
    throw new Error("PhonePe could not be opened. Please try again or choose another payment method.");
  }
  try {
    win.localStorage.setItem(KEY, JSON.stringify({ ...details, reference: payment.reference }));
  } catch {
    // Private browsing: the return page still works from the server's answer.
  }
  win.location.assign(payment.redirectUrl);
}

/** What this browser was paying for, if the reference matches. */
export function readPhonePeCheckout(reference, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY) || "null");
    return saved?.reference === reference ? saved : null;
  } catch {
    return null;
  }
}

export function clearPhonePeCheckout(storage = globalThis.localStorage) {
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Quick at first, then slower; stops after about three minutes. Returns null when it is time to stop. */
export function nextPollDelay(attempt) {
  if (attempt < 10) return 3000;
  if (attempt < 20) return 6000;
  if (attempt < 29) return 10000;
  return null;
}

/** Turns the server's answer into what the return page should show. */
export function returnOutcome(status) {
  if (!status) return "checking";
  if (status.state === "COMPLETED") return status.orderCancelled ? "refunding" : "paid";
  if (status.state === "FAILED") return "failed";
  if (status.state === "REVIEW") return "review";
  return "checking";
}

export const PAYMENT_METHOD_LABELS = {
  WALLET: "Wallet",
  PAY_AT_STALL: "Pay at Stall",
  RAZORPAY: "Razorpay",
  PHONEPE: "PhonePe",
};
