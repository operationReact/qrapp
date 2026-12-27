/** What was typed, as a ten-digit number: drops spaces, +91 and a leading 0. */
export function tenDigits(text) {
  const digits = String(text ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}
export const isPhone = (text) => /^[1-9]\d{9}$/.test(tenDigits(text));
export const spaced = (phone) => `${phone.slice(0, 5)} ${phone.slice(5)}`;
/** The first number is needed; the second may stay empty. */
export const phonesReady = (first, second) => isPhone(first) && (!tenDigits(second) || (isPhone(second) && tenDigits(first) !== tenDigits(second)));
