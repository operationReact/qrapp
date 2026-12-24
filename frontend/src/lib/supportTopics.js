// Help desk wording shared by the customer Help Centre and the admin Help Desk.
// Category ids must match SupportTicketService.CATEGORIES on the server.

export const TICKET_TYPES = {
  COMPLAINT: { label: "Complaint", blurb: "Something went wrong with an order, the food or the service." },
  SUPPORT: { label: "Support request", blurb: "Questions, payments and refunds, your account or the app." },
};

export const TICKET_CATEGORIES = {
  COMPLAINT: [
    ["WRONG_OR_MISSING_ITEM", "Wrong or missing item"],
    ["FOOD_QUALITY", "Food quality or taste"],
    ["FOOD_SAFETY", "Food safety (foreign object, illness)"],
    ["LONG_WAIT", "Long wait or late order"],
    ["STAFF_BEHAVIOUR", "Staff behaviour"],
    ["HYGIENE", "Hygiene or cleanliness"],
    ["BILLING", "Overcharged or billing issue"],
    ["OTHER", "Something else"],
  ],
  SUPPORT: [
    ["ORDER_HELP", "Help with an order"],
    ["PAYMENT_REFUND", "Payment or refund"],
    ["WALLET", "Wallet"],
    ["PRE_ORDER", "Pre-orders"],
    ["PARTY_ORDER", "Party orders"],
    ["ACCOUNT_LOGIN", "Account or login"],
    ["APP_PROBLEM", "App problem"],
    ["FEEDBACK", "Feedback or suggestion"],
    ["OTHER", "Something else"],
  ],
};

export const TICKET_STATUS = {
  OPEN: { label: "Open", tone: "open" },
  IN_PROGRESS: { label: "In progress", tone: "progress" },
  WAITING_ON_CUSTOMER: { label: "Waiting for your reply", staffLabel: "Waiting on customer", tone: "waiting" },
  RESOLVED: { label: "Resolved", tone: "done" },
  CLOSED: { label: "Closed", tone: "closed" },
};

export const STAFF_STATUS_CHOICES = ["OPEN", "IN_PROGRESS", "WAITING_ON_CUSTOMER", "RESOLVED"];

export function categoryLabel(type, category) {
  // Raised by the Report and Block buttons on shared photos, so it isn't a choice in the form.
  if (category === "PHOTO_REPORT") return "Reported photo";
  const found = (TICKET_CATEGORIES[type] || []).find(([id]) => id === category);
  return found ? found[1] : "Something else";
}

export function statusLabel(status, forStaff = false) {
  const s = TICKET_STATUS[status];
  if (!s) return status || "";
  return forStaff && s.staffLabel ? s.staffLabel : s.label;
}

export function isActiveStatus(status) {
  return status === "OPEN" || status === "IN_PROGRESS" || status === "WAITING_ON_CUSTOMER";
}

/** Normalises ?type= and ?category= from links such as "Report an issue" on an order. */
export function initialTicketDraft(search = {}) {
  const type = String(search.type || "").toUpperCase();
  const safeType = TICKET_TYPES[type] ? type : "";
  const category = String(search.category || "").toUpperCase();
  const safeCategory = safeType && TICKET_CATEGORIES[safeType].some(([id]) => id === category) ? category : "";
  const orderId = /^\d{1,12}$/.test(String(search.orderId || "")) ? Number(search.orderId) : null;
  return { type: safeType, category: safeCategory, orderId };
}

export function formatTicketTime(value) {
  if (!value) return "";
  const date = new Date(String(value).slice(0, 19) + "+05:30");
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}
