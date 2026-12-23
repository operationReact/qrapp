import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import MissingImagesSheet from "@/components/admin/MissingImagesSheet";
import { menuOptions } from "@/query/options/menu";
import { menuDishes } from "@/lib/customerHomePresentation";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import "@/styles/menu-tool-page.css";

export const Route = createFileRoute("/admin/(menu)/menu-image-studio")({
  component: function MenuImageStudioPage() {
    const { activeLocationId } = useActiveLocation();
    const { data: menu = [], isLoading } = useQuery({ ...menuOptions({ locationId: activeLocationId }), select: menuDishes });
    return (
      <main className="bb-tool-page-wrap" data-testid="menu-image-studio-page">
        {isLoading
          ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading menu…</p>
          : <MissingImagesSheet asPage open onOpenChange={() => {}} items={menu} />}
      </main>
    );
  },
});
