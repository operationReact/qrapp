import { createFileRoute } from "@tanstack/react-router";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { useLocation } from "@/context/LocationContext";
import CostCenterPanel from "@/components/admin/dashboard/CostCenterPanel";

export const Route = createFileRoute("/admin/cost-expenses")({
  component: () => <RoleGuard roles={ROLE.SUPER_ADMIN}><CostExpensesPage /></RoleGuard>,
});

function CostExpensesPage() {
  const { activeLocationId, availableLocations, isLoading } = useLocation();
  return (
    <main className="bb-cost-expenses-page" data-testid="cost-expenses-page">
      <h1 className="sr-only md:not-sr-only md:mb-4 md:text-2xl md:font-bold md:tracking-tight">Cost &amp; Expenses</h1>
      {isLoading ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading locations…</p> :
        <CostCenterPanel key={activeLocationId ?? "all"} locationId={activeLocationId} locations={availableLocations} />}
    </main>
  );
}
