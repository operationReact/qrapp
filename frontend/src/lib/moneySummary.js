import { VENDOR, addUp, overFees } from "./itemPricing.js";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const fix = value => Math.round((value + Number.EPSILON) * 100) / 100;
const known = rows => (rows || []).filter(row => row.operatingModel !== "NOT_SET");
const gstOf = total => fix(total.gst + total.commissionTax);

/** Turns the earnings report into the super admin's three questions: what we keep, what GST is due, and what operators get. */
export function moneySummary(report) {
  const rows = known(report.locations), total = addUp(rows);
  const operated = rows.filter(row => row.operatingModel === VENDOR), own = rows.filter(row => row.operatingModel !== VENDOR);
  const fees = addUp(operated), over = overFees(fees), ours = addUp(own), unset = addUp((report.locations || []).filter(row => row.operatingModel === "NOT_SET"));
  const days = [...new Set(known(report.days).map(row => row.day))].sort().map(day => ({ day, total: addUp(known(report.days).filter(row => row.day === day)) }));
  const daily = of => days.map(({ day, total: sum }) => ({ day, value: of(sum) }));
  const views = [
    { key: "earns", name: "We earn", value: total.broEarns, days: daily(sum => sum.broEarns), empty: "Nothing earned in this period yet.",
      note: own.length ? "Before rent, salaries and other expenses." : null,
      rows: [
        operated.length > 0 && { key: "platform", name: "Platform fee", note: "for the software", value: fees.platformFee },
        operated.length > 0 && { key: "revenue", name: "Revenue share", note: "from operators' sales", value: fees.revenueShare },
        operated.length > 0 && Math.abs(over) >= 0.01 && { key: "over", name: over > 0 ? "Left after approved payouts" : "Fees given up", note: over > 0 ? "sales less what operators are paid" : "to pay operators the approved amount", value: over },
        own.length > 0 && { key: "own", name: "Profit where Bro & Bro is the operator", note: "after food cost, GST and payment fees", value: ours.broEarns },
      ].filter(Boolean) },
    { key: "gst", name: "GST to pay", value: gstOf(total), days: daily(gstOf), empty: "No GST in this period yet.",
      note: rows.length ? "As recorded on orders, before any credit for GST on your purchases." : null,
      rows: rows.length ? [
        { key: "food", name: "GST on food", note: "collected from customers", value: fix(total.gst - total.packedGst) },
        total.packedSales > 0 && { key: "packed", name: "GST on MRP products", note: "inside the MRP", value: total.packedGst },
        operated.length > 0 && { key: "fees", name: "GST on our fees", note: "charged to operators", value: total.commissionTax },
      ].filter(Boolean) : [] },
    { key: "operators", name: "Operators get", value: total.vendorReceives, days: daily(sum => sum.vendorReceives), empty: "No operator sales in this period yet.",
      note: operated.length ? "After GST, our fees and payment fees. Food cost is theirs to pay from this." : null,
      rows: operated.map(row => ({ key: `${row.locationId}-${row.operatorName}`, name: row.operatorName || row.locationName, note: row.operatorName ? row.locationName : null, value: Number(row.vendorReceives) })) },
  ];
  return {
    views,
    facts: [
      { name: "Sales", value: total.sales }, { name: "Orders", value: total.orders, count: true },
      { name: "We earn per order", value: total.orders ? fix(total.broEarns / total.orders) : 0 },
      { name: "We keep, of sales", value: total.sales ? Math.round(total.broEarns / total.sales * 1000) / 10 : 0, percent: true },
      { name: "Online payment fees", value: total.gateway }, { name: "MRP product sales", value: total.packedSales },
    ],
    warnings: [
      unset.orders > 0 && `${plural(unset.orders, "order", "orders")} not counted: they were placed before the food court had an operator.`,
      report.ordersLeftOut > 0 && `${plural(report.ordersLeftOut, "paid order", "paid orders")} not counted: pre-order, refunded or not finished yet.`,
      total.quantityWithoutCost > 0 && ours.quantityWithoutCost > 0 && `${plural(ours.quantityWithoutCost, "item", "items")} sold where Bro & Bro is the operator have no food cost, so real profit is lower.`,
    ].filter(Boolean),
  };
}
