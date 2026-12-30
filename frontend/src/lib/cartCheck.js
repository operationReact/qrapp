// A cart is saved on the phone, so its prices can be weeks old. The server's answer always wins.
const lineKeyOf = (line) => line.lineKey ?? String(line.id);
const samePrice = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

export const cartCheckLines = (cart) =>
  cart.map((line) => ({ itemId: line.id, optionIds: (line.addonOptions ?? []).map((option) => option.id) }));

/** Puts today's prices on the cart. `checked` answers `asked` (the lines that were sent), in the same order. */
export function applyCartCheck(cart, asked, checked) {
  if (!Array.isArray(checked) || checked.length !== asked.length) return { cart, changes: [] };
  const answers = new Map(asked.map((line, index) => [lineKeyOf(line), checked[index]]));
  const changes = [];
  let touched = false;
  const next = cart.map((line) => {
    const answer = answers.get(lineKeyOf(line));
    if (!answer) return line;
    const unavailable = !answer.available;
    const price = unavailable ? line.price : Number(answer.unitPrice);
    if (Boolean(line.unavailable) === unavailable && samePrice(line.price, price)) return line;
    touched = true;
    if (!unavailable && !samePrice(line.price, price)) changes.push({ key: lineKeyOf(line), name: line.name, from: Number(line.price), to: price });
    return { ...line, price, unavailable };
  });
  return { cart: touched ? next : cart, changes };
}

/** True when the payment about to open is for more than the customer was shown. `paise` comes from the server. */
export const chargesMoreThanShown = (paise, shownRupees) =>
  Number.isFinite(Number(paise)) && Number(paise) - Math.round(Number(shownRupees) * 100) > 5;

/** The server refused the order because the cart was out of date; nothing was charged. */
export const isCartOutdated = (error) => ["PRICE_CHANGED", "ITEM_UNAVAILABLE"].includes(error?.response?.data?.code);
