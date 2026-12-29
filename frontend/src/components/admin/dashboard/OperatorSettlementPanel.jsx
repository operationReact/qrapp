import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services";

const money = amount => amount == null ? "Not available" : new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(amount));
export default function OperatorSettlementPanel({locationId,userId}) {
  const query = useQuery({
    queryKey:["operator","location-admin-settlements",userId,locationId],
    queryFn:async()=> (await apiClient.get("/api/operator/location-admin/settlements",{params:{locationId}})).data,
    enabled:locationId!=null,
  });
  if(locationId==null)return null;
  return <section className="rounded-xl border border-stone-200 bg-white p-4" data-testid="operator-settlement-panel">
    <h2 className="text-base font-semibold text-stone-900">Settlements &amp; payouts</h2>
    <p className="mt-1 text-sm text-stone-500">For each approved item sold, you receive its cost plus your approved profit.</p>
    {query.isLoading?<p role="status" className="mt-3 text-sm">Loading statements…</p>:query.isError?<div role="alert" className="mt-3 text-sm text-red-700">Unable to load statements. <button type="button" className="underline" onClick={()=>query.refetch()}>Retry</button></div>:!query.data?.length?<p className="mt-3 text-sm text-stone-600">No approved operator statements are available for this food court.</p>:<div className="mt-3 grid gap-3 sm:grid-cols-2">{query.data.map(statement=><article key={statement.id} className="rounded-lg border border-stone-200 p-3">
      <p className="text-sm font-medium">Statement #{statement.id}</p>
      <p className="text-xs text-stone-500">{statement.periodFrom} – {statement.periodTo}</p>
      <p className="mt-2 text-lg font-semibold">{money(statement.approvedAmount)}</p>
      <p className="text-sm">Payout: {String(statement.payoutState||"Unknown").replaceAll("_"," ")}</p>
      <dl className="mt-2 grid gap-1 text-xs text-stone-600">
        {[["Gateway charges",statement.gatewayCharges],["Refund deduction",statement.refundDeduction],["Cash you already collected",statement.collectionAdjustment]].filter(([,value])=>Number(value)>0).map(([label,value])=><div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd>{money(value)}</dd></div>)}
      </dl>
    </article>)}</div>}
  </section>;
}
