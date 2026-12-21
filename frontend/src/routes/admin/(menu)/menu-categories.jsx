import { createFileRoute } from "@tanstack/react-router";
import CategoriesManageModal from "@/components/admin/CategoriesManageModal";
import "@/styles/menu-tool-page.css";

export const Route = createFileRoute("/admin/(menu)/menu-categories")({
  component: () => (
    <main className="bb-tool-page-wrap" data-testid="category-management-page">
      <CategoriesManageModal asPage view="active" />
    </main>
  ),
});
