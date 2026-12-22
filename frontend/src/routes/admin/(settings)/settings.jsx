import { createFileRoute, Navigate, useLocation } from "@tanstack/react-router";
import { useAuth } from "@/context/AuthContext";
import { useState } from "react";
import { clearAllApplicationCache } from "@/services/cache-service";
import AdminHeader from "@/components/admin/AdminHeader";
import {
  TrashIcon,
} from "@phosphor-icons/react";

export const Route = createFileRoute("/admin/(settings)/settings")({
  component: GlobalControlsPage,
});

function GlobalControlsPage() {
  const { isAdmin, isSuperUser } = useAuth();
  const { pathname } = useLocation();

  const [clearingCache, setClearingCache] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");

  const handleClearCache = async () => {
    setClearingCache(true);
    setCacheMessage("");
    try {
      await clearAllApplicationCache();
      setCacheMessage("✓ Cache cleared successfully! Refreshing app...");
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (error) {
      console.error("Error clearing cache:", error);
      setCacheMessage("✗ Error clearing cache. Please try again.");
    } finally {
      setClearingCache(false);
    }
  };

  if (!isAdmin && !isSuperUser) {
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  }

  return (
    <>
      <AdminHeader
        title="Global Controls"
        description="Clear cached data across the app."
      />
      <div className="px-4 py-5 max-w-2xl space-y-6">

        {/* ── Cache Management ── */}
        <section className="rounded-xl border border-border bg-white overflow-hidden">
          <div className="px-4 pt-4 pb-2 flex items-center gap-2 border-b border-gray-100">
            <TrashIcon weight="bold" className="size-4 text-red-600" />
            <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">
              Cache & Performance
            </h2>
          </div>
          <div className="px-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-gray-900">Clear All Cache</div>
                <div className="text-xs text-gray-500 mt-0.5 max-w-sm">
                  Clear browser storage, server cache, and service workers. This can help resolve display issues or refresh stale data.
                </div>
              </div>
              <button
                onClick={handleClearCache}
                disabled={clearingCache}
                className="px-4 py-2 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-600 font-medium rounded-lg transition-colors text-sm whitespace-nowrap"
              >
                {clearingCache ? "Clearing…" : "Clear Cache"}
              </button>
            </div>
            {cacheMessage && (
              <div className={`mt-3 text-xs p-2 rounded ${
                cacheMessage.startsWith("✓") 
                  ? "bg-emerald-50 text-emerald-700" 
                  : "bg-red-50 text-red-700"
              }`}>
                {cacheMessage}
              </div>
            )}
          </div>
        </section>

      </div>
    </>
  );
}

