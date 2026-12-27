import PropTypes from "prop-types";

const money = amount => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(amount || 0));

/** What an approved statement is made of. Statements from before this detail existed simply show fewer lines. */
export function StatementLines({ statement: s }) {
  const rows = [
    ["Food sales, without GST", s.foodSales], ["Your MRP sales, without GST", s.mrpSales], ["GST on your MRP sales, for you to pay", s.mrpTax], ["Fee for selling Bro & Bro’s MRP stock", s.mrpHandling],
    ["Platform fee", -s.platformFee], ["Revenue share", -s.revenueShare], ["Bro & Bro’s share on MRP", -s.mrpShare], ["GST on these fees", -s.commissionTax],
    ["TCS, claim it in your GST return", -s.withholding], ["Payment company fee", -s.gatewayCharges], ["Refunds recovered", -s.refundDeduction], ["Other deductions", -s.collectionAdjustment],
  ].filter(([, value]) => Number(value));
  return <dl className="mt-2 divide-y divide-stone-100 text-sm">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3 py-1.5"><dt className="min-w-0 text-stone-600">{label}</dt><dd className="shrink-0 font-medium tabular-nums">{value < 0 ? "− " : ""}{money(Math.abs(value))}</dd></div>)}</dl>;
}
StatementLines.propTypes = { statement: PropTypes.object.isRequired };
