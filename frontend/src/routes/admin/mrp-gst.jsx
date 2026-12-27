import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import { Locations } from "@/components/mrp-gst/Locations";
import { ProductRates } from "@/components/mrp-gst/ProductRates";
import { MonthReport } from "@/components/mrp-gst/MonthReport";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-gst.css";

export const Route = createFileRoute("/admin/mrp-gst")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><MrpGst /></RoleGuard> });

function MrpGst() {
  const client = useQueryClient(), [tab, setTab] = useState("locations");
  const setup = useQuery({ queryKey: ["mrp-gst"], queryFn: () => apiClient.get("/api/admin/mrp-gst").then(r => r.data) });
  const refresh = () => ["mrp-gst", "mrp-gst-report", "mrp-products", "admin"].forEach(key => client.invalidateQueries({ queryKey: [key] }));
  const missing = setup.data?.products.filter(p => p.missing).length, open = setup.data?.locations.filter(l => !l.operatingModel || (l.operatingModel === "OPERATOR_MANAGED" && !l.mrpSeller)).length;
  const tabs = [["locations", "Locations", open], ["products", "GST rates", missing], ["month", "Month end", 0]];
  return <main className="kh kh-page mg" data-testid="mrp-gst">
    <header className="mg-top"><h1 className="sr-only">MRP GST &amp; Share</h1><p>Whoever’s name is on the supplier’s bill owns the stock, claims its GST, and pays the GST when it sells.</p></header>
    <div className="kh-tabs mg-tabs" role="tablist" aria-label="MRP GST and share">{tabs.map(([key, label, waiting]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}{waiting > 0 && <b aria-label={`${waiting} to do`}>{waiting}</b>}</button>)}</div>
    {tab === "month" ? <MonthReport /> : setup.isPending ? <p className="kh-empty" role="status">Loading…</p>
      : setup.isError ? <p className="kh-empty" role="alert"><b>This couldn’t be loaded</b><button type="button" className="kh-link" onClick={() => setup.refetch()}>Try again</button></p>
        : tab === "locations" ? <Locations setup={setup.data} onSaved={refresh} /> : <ProductRates setup={setup.data} onSaved={refresh} />}
  </main>;
}
