import React from "react";

export function KPIStrip({ stats }) {
  const kpis = [
    { label: "Pending", value: stats.pending ?? "—", color: "warning" },
    { label: "Approved", value: stats.approved ?? "—", color: "success" },
    { label: "Live", value: stats.published ?? "—", color: "info" },
    { label: "Rejected", value: stats.rejected ?? "—", color: "error" },
  ];

  const colorMap = {
    warning: "bg-[var(--cc-warning-bg)] text-[var(--cc-warning)]",
    success: "bg-[var(--cc-success-bg)] text-[var(--cc-success)]",
    info: "bg-[var(--cc-info-bg)] text-[var(--cc-info)]",
    error: "bg-[var(--cc-error-bg)] text-[var(--cc-error)]",
  };

  return (
    <div className="grid grid-cols-4 gap-1.5">
      {kpis.map((kpi) => (
        <div
          key={kpi.label}
          className={`min-w-0 rounded-lg px-1 py-2 text-center ${colorMap[kpi.color]}`}
        >
          <p className="text-xs font-semibold opacity-75">{kpi.label}</p>
          <p className="text-lg font-bold">{kpi.value}</p>
        </div>
      ))}
    </div>
  );
}
