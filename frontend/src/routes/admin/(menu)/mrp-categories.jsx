import { createFileRoute } from "@tanstack/react-router";
import { useLocation } from "@/context/LocationContext";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import ProductCategoryImages from "@/components/admin/ProductCategoryImages";

export const Route = createFileRoute("/admin/(menu)/mrp-categories")({
  component: MrpCategoriesPage,
});
function MrpCategoriesPage() {
  const { activeLocationId: locationId } = useLocation();
  return <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER]}>
    <main className="mx-auto w-full max-w-5xl p-3 sm:p-5">
      {locationId ? <ProductCategoryImages key={locationId} locationId={String(locationId)}/> : <p className="rounded-xl bg-white p-4 text-sm">Select a location to manage its product categories.</p>}
    </main>
  </RoleGuard>;
}
