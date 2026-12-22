import { createFileRoute } from "@tanstack/react-router";
import { RoleGuard } from "@/components/RoleGuard";
import { PaymentMethodsPanel } from "@/components/admin/ControlCenter";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { ROLE } from "@/lib/roles";

export const Route = createFileRoute("/admin/(settings)/global-controls")({
  component: () => <RoleGuard roles={ROLE.SUPER_ADMIN}><SettingsPage /></RoleGuard>,
});

function SettingsPage() {
  const { activeLocation } = useActiveLocation();
  return (
    <div className="max-w-2xl">
      <div className="px-4 pt-6 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-[28px] leading-tight">Settings</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Choose how customers can pay at each location.</p>
      </div>
      {/* Changing the location in the page header moves this panel to it. */}
      <div key={activeLocation?.id ?? "none"} className="admin-control-center px-4 pb-8 grid gap-3">
        <PaymentMethodsPanel />
      </div>
    </div>
  );
}
