import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import BulkMenuUploadModal from "@/components/admin/BulkMenuUploadModal";
import "@/styles/menu-tool-page.css";

export const Route = createFileRoute("/admin/(menu)/menu-bulk-upload")({
  component: function BulkMenuUploadPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    return (
      <main className="bb-tool-page-wrap" data-testid="bulk-menu-upload-page">
        <BulkMenuUploadModal
          asPage
          open
          onClose={() => navigate({ to: "/admin/menu" })}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["menu"] });
            queryClient.invalidateQueries({ queryKey: ["categories"] });
          }}
        />
      </main>
    );
  },
});
