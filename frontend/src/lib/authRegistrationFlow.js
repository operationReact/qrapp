/**
 * Keep the chosen company scoped to the selected food court.
 * Client-side guard only; the backend must enforce the same relationship.
 */
export function validateLocationCompanySelection({ locationId, companyId, locations, companies }) {
  const locationIsValid = Array.isArray(locations)
    && locations.some((item) => String(item.id) === String(locationId) && item.active !== false && item.isActive !== false);
  if (!locationId || !locationIsValid) return "Choose your food court location to continue.";

  const companyIsValid = Array.isArray(companies)
    && companies.some((item) => String(item.id) === String(companyId));
  if (!companyId || !companyIsValid) return "Choose a company from this location to continue.";

  return null;
}

/** Accept national numbers or a pasted +91 / 91 / 0 prefixed number. */
export function normalizeIndianMobileInput(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

/** The first thing wrong with the form, and the field it belongs to. */
export function findCustomerDetailsError({ name, phone, password, specialDate, specialDayType, specialDayCustomLabel, passwordOptional = false }) {
  if (!String(name ?? "").trim()) return { field: "name", message: "Enter your full name." };
  if (!/^[6-9]\d{9}$/.test(phone ?? "")) return { field: "mobile", message: "Enter all 10 digits of your WhatsApp number." };
  if (!passwordOptional && !password) return { field: "password", message: "Use at least 8 characters." };
  if (password && (typeof password !== "string" || password.length < 8 || !password.trim())) return { field: "password", message: "Use at least 8 characters." };
  if (new TextEncoder().encode(password || "").length > 72) return { field: "password", message: "That’s too long. Keep it under 72 characters." };
  if (specialDayType && !specialDate) return { field: "special-date", message: "Choose a date for your special occasion." };
  if (specialDate && !specialDayType) return { field: "occasion", message: "Choose the occasion." };
  if (specialDayType === "Other" && !String(specialDayCustomLabel ?? "").trim()) return { field: "occasion-label", message: "Enter the occasion." };
  return null;
}

export const validateCustomerDetails = (details) => findCustomerDetailsError(details)?.message ?? null;
