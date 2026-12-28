import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CircleAlert, ChevronRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePartner } from "@/context/PartnerContext";
import { InsightLoading } from "@/components/partner/PartnerInsightsComponents";
import { ExecutivePdfButton, ReportCard, ReportFilters, useReportExports } from "@/components/partner/PartnerReportsComponents";
import { businessToday, REPORT_MAX_RANGE_DAYS, reportErrorMessage, REPORT_META, reportParams, resolveRange, validateRange } from "@/lib/partnerReports";
import { usePartnerEarns } from "@/query/options/partner-finance";
import { partnerReportCatalogOptions, partnerReportSummaryOptions } from "@/query/options/partner-reports";

export const Route = createFileRoute("/partner/reports")({ component: PartnerReports });

function PartnerReports() {
  const {analyticsLocationId,analyticsPreset:preset,setAnalyticsPreset:setPreset,analyticsCustom, setAnalyticsCustom:setCustom}=usePartner();
  const today = businessToday();
  const [selected,setSelected]=useState(null);
  const custom=analyticsCustom||resolveRange("last7",today);
  const location=analyticsLocationId;
  const range = useMemo(() => resolveRange(preset, today, custom), [preset, today, custom]);
  const catalog = useQuery(partnerReportCatalogOptions());
  const rangeError = validateRange(range, today, catalog.data?.maxRangeDays || REPORT_MAX_RANGE_DAYS);
  const filters = { locationId: location, ...range };
  const earns = usePartnerEarns();
  const descriptors = useMemo(() => (catalog.data?.reports || []).filter(({ type }) => earns || type !== "finance"), [catalog.data?.reports, earns]);
  const summaries = useQueries({
    queries: descriptors.map((descriptor) => partnerReportSummaryOptions(
      descriptor.type,
      reportParams(filters, descriptor.type),
      { enabled: descriptor.type===selected && descriptor.available && !rangeError },
    )),
  });
  const exports = useReportExports(filters);

  return (
    <section className="partner-analytics-page partner-rpt-page">
      <div className="partner-analytics-heading">
        <div><h1>Reports</h1></div>
        <div className="partner-rpt-heading-actions"><ExecutivePdfButton exports={exports} disabled={Boolean(rangeError) || catalog.isLoading || catalog.isError} /></div>
      </div>
      <nav className="bb-business-switch" aria-label="Business destinations"><Link to="/partner/performance" search={{section:"sales"}} className="">Performance</Link><Link to="/partner/insights" search={{section:"adoption"}} className="">Employees</Link><Link to="/partner/reports" className="is-active">Reports</Link></nav><ReportFilters preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} today={today} range={range} error={rangeError} />
      {catalog.isLoading ? <InsightLoading /> : catalog.isError ? (
        <div className="partner-inline-error partner-rpt-error" role="alert">
          <p><CircleAlert className="size-4 shrink-0" />{reportErrorMessage(catalog.error, "Reports are temporarily unavailable. Please retry.")}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => catalog.refetch()}>Retry</Button>
        </div>
      ) : (
        <div className="bb-report-directory">
          {descriptors.map((descriptor,index)=><div key={descriptor.type}><button className="bb-report-entry" type="button" aria-expanded={selected===descriptor.type} onClick={()=>setSelected(selected===descriptor.type?null:descriptor.type)}><FileText size={18}/><span><b>{REPORT_META[descriptor.type]?.title||descriptor.title}</b><small>{descriptor.available?"Preview & export":"Unavailable"}</small></span><ChevronRight size={16}/></button>{selected===descriptor.type&&<ReportCard descriptor={descriptor} query={summaries[index]} disabled={Boolean(rangeError)} exports={exports}/>}</div>)}
        </div>
      )}
    </section>
  );
}
