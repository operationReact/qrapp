import { isVendor, percentText, profitOnCost } from "./itemPricing.js";

export const rupee = value => `₹${Math.abs(Number(value)).toFixed(2)}`;

/** Where every rupee of the price goes, one charge to a row, and what each % is taken on. The rows add up to the price. */
export function priceRows(split, terms, gstRate, promised, autoPriced) {
  const operator = isVendor(terms), loss = split.profit < 0, who = operator ? "Operator" : "Your", beforeGst = rupee(split.paid - split.gst), base = `${beforeGst}, the price before food GST`;
  const percent = operator ? Number(promised) : profitOnCost(split.profit, split.cost), agreed = split.profit !== null && Number.isFinite(percent) && String(promised).trim() !== "";
  return [
    split.profit !== null && { key: "cost", name: "Cost to make", value: split.cost },
    split.profit === null ? { key: "profit", name: "Left for cost and profit", value: split.left }
      : { key: "profit", name: `${who} ${loss ? "loss" : "profit"}`, note: agreed && split.cost > 0 && `${percentText(Math.abs(percent))} of ${rupee(split.cost)}, the cost to make`, value: split.profit, loss },
    operator && { key: "platform", name: "Platform fee", note: `${percentText(terms.platformFee)} of ${base}`, value: split.platformFee },
    operator && { key: "revenue", name: "Revenue share", note: `${percentText(terms.revenueShare)} of ${base}`, value: split.revenueShare },
    split.feesTax > 0 && { key: "feesTax", name: "GST on both fees", note: `${percentText(terms.commissionTax)} of ${rupee(split.fees)}, the two fees above`, value: split.feesTax },
    { key: "gst", name: "GST on food", note: `${percentText(gstRate)} of ${base}`, value: split.gst },
    split.extra !== 0 && { key: "extra", name: split.extra < 0 ? "Difference, paid by Bro & Bro" : "Extra, kept by Bro & Bro", note: autoPriced ? "from rounding the price to end in 0, 5 or 9" : "because you set the price yourself", value: split.extra, loss: split.extra < 0 },
    { key: "gateway", name: "Online payment fee", note: `${percentText(terms.gatewayFee)} of ${rupee(split.paid)}, the selling price${split.gatewayTax > 0 ? `, + ${percentText(terms.gatewayTax)} GST on that fee` : ""}`, value: split.gateway },
  ].filter(Boolean);
}
