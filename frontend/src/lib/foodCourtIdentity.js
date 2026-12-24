const text = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

/** The vendor credited for running this food court, or "". */
export const operatorNameOf = (location) => text(location?.operatorName);

/** Where the food court is inside its building ("Block B, floor 1"), from the address saved for it, or "". */
export function spotOf(location) {
  const spot = [location?.addressLine1, location?.addressLine2].map(text).filter(Boolean).join(", ")
    .replace(/\s-(?=\w)/g, " ") // "block -B" is typed often; it reads better as "Block B".
    .replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
  return spot.toLowerCase() === text(location?.name).toLowerCase() ? "" : spot;
}

/** The spot plus landmark and city, for places with room to wrap. */
export const placeOf = (location) => [spotOf(location), text(location?.landmark), text(location?.city)].filter(Boolean).join(", ");

/** The remembered food court can be older than its details, so prefer the freshly loaded one. */
export const freshLocation = (active, available = []) => available.find((item) => String(item.id) === String(active?.id)) || active || null;
