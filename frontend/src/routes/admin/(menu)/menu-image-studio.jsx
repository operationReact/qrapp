import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import MissingImagesSheet from "@/components/admin/MissingImagesSheet";
import { menuOptions } from "@/query/options/menu";
import { menuDishes } from "@/lib/customerHomePresentation";
import { useLocation as useActiveLocation } from "@/context/LocationContext";

export const Route = createFileRoute("/admin/(menu)/menu-image-studio")({
  component: function MenuImageStudioPage() {
    const { activeLocationId } = useActiveLocation();
    const { data: menu = [], isLoading } = useQuery({ ...menuOptions({ locationId: activeLocationId }), select: menuDishes });
    return (
      <main className="kh kh-page" data-testid="menu-image-studio-page">
        {isLoading
          ? <p role="status" className="kh-empty">Loading…</p>
          : <MissingImagesSheet asPage items={menu} />}
      </main>
    );
  },
});
