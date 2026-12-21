import { createFileRoute } from "@tanstack/react-router";
import CategoriesManageModal from "@/components/admin/CategoriesManageModal";
import "@/styles/menu-tool-page.css";

export const Route = createFileRoute("/admin/(menu)/menu-trash")({
  component: () => (
    <main className="bb-tool-page-wrap" data-testid="menu-trash-page">
      <CategoriesManageModal asPage view="trash" />
    </main>
  ),
});
