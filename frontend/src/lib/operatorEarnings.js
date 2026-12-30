const n = value => Number(value || 0);
const some = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** What the operator's dashboard shows. Their own dishes make the profit percentage: profit on the making cost, as they entered it. */
export function operatorEarnings(data, before) {
  const cost = n(data.dishCost), profit = n(data.dishProfit), share = n(data.productShare), other = n(data.otherAmount), payout = n(data.payout);
  const unsplit = Math.round((n(data.dishAmount) - cost - profit) * 100) / 100; // Sold before the cost was saved with the order.
  const rows = [
    { key: "cost", name: "Making cost", note: "What it cost you to make the food, paid back in full", value: cost },
    { key: "profit", name: "Your profit", note: `From ${some(n(data.dishesSold), "dish", "dishes")} sold`, value: profit },
    unsplit > 0 && { key: "other", name: "Other approved dishes", note: "Their cost was not saved with the order", value: unsplit },
    n(data.otherOrders) > 0 && { key: "older", name: `${some(n(data.otherOrders), "order")} with older dishes`, note: "These dishes have no approved cost and profit yet. This is an estimate; your statement has the final amount.", value: other },
  ].filter(Boolean);
  const previous = before ? n(before.payout) : 0;
  return { payout, cost, profit, share, rows, orders: n(data.orders), productsSold: n(data.productsSold), estimated: n(data.otherOrders) > 0,
    percent: cost > 0 ? Math.round(profit / cost * 1000) / 10 : null,
    change: previous > 0 ? Math.round((payout - previous) / previous * 100) : null,
    days: (data.days || []).map(day => ({ day: day.day, value: n(day.payout) })) };
}
