import { createFileRoute } from "@tanstack/react-router";
import { useLocation } from "@/context/LocationContext";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import "@/styles/expense-khata.css";
import ProductCategoryImages from "@/components/admin/ProductCategoryImages";

export const Route = createFileRoute("/admin/(menu)/mrp-categories")({
  component: MrpCategoriesPage,
});
function MrpCategoriesPage() {
  const { activeLocationId: locationId } = useLocation();
  return <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER]}>
    <main className="kh kh-page">
      {locationId ? <ProductCategoryImages key={locationId} locationId={String(locationId)}/> : <p className="kh-empty">Choose a location to see its categories.</p>}
    </main>
  </RoleGuard>;
}
