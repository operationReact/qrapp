import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import "@/styles/hall-of-happiness-admin.css";
import { ConfettiIcon, PlusIcon, ArrowLeftIcon, DotsThreeVerticalIcon, HeartIcon, SidebarIcon } from "@phosphor-icons/react";
import { adminHallOfHappinessOptions } from "@/query/options/admin-hall-of-happiness";
import { hallOfHappinessConfigOptions } from "@/query/options/hall-of-happiness";
import { adminLocationsOptions } from "@/query/options/management";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useAuth } from "@/context/AuthContext";
import { canSelectAllLocations } from "@/lib/roles";
import {
  createCuratedHallPhoto,
  runHallPhotoAction,
  updateAdminHallPhoto,
  setHallOfHappinessEnabled,
} from "@/services/hall-of-happiness-service";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Check, ChevronDown, Globe, MapPin } from "lucide-react";
import { KPIStrip } from "@/components/admin/hall-of-happiness/KPIStrip";
import { SearchToolbar } from "@/components/admin/hall-of-happiness/SearchToolbar";
import { MemoryGrid } from "@/components/admin/hall-of-happiness/MemoryGrid";
import { FilterSheet } from "@/components/admin/hall-of-happiness/FilterSheet";
import { MemoryDetailView } from "@/components/admin/hall-of-happiness/MemoryDetailView";
import { AddMemoryFlow } from "@/components/admin/hall-of-happiness/AddMemoryFlow";
import { QuickFilterPills } from "@/components/admin/hall-of-happiness/QuickFilterPills";
import { HeroMoment } from "@/components/admin/hall-of-happiness/HeroMoment";

export const Route = createFileRoute("/admin/(orders)/hall-of-happiness")({
  component: HallOfHappinessAdminPage,
});

function HallOfHappinessAdminPage() {
  const navigate = useNavigate();
  const { toggleSidebar } = useSidebar();
  const client = useQueryClient();
  const { user } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const canGlobal = canSelectAllLocations(user);
  const { data: locations = [] } = useQuery(adminLocationsOptions());

  // Filter state
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [consent, setConsent] = useState("");
  const [orderId, setOrderId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const configLocationId = locationFilter || activeLocationId;
  const configLocation = locations.find((location) => String(location.id) === String(configLocationId));
  const selectedLocation = locations.find((location) => String(location.id) === String(locationFilter));
  const configQuery = useQuery(hallOfHappinessConfigOptions(configLocationId));
  const configMutation = useMutation({
    mutationFn: (enabled) => setHallOfHappinessEnabled(configLocationId, enabled),
    onSuccess: () => { client.invalidateQueries({ queryKey: ["hall-of-happiness"] }); toast.success("Gallery visibility updated"); },
    onError: () => toast.error("Unable to change gallery visibility"),
  });
  const [page, setPage] = useState(0);

  // UI state
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [addMemoryOpen, setAddMemoryOpen] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState(null);

  // Build query params
  const params = {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(status ? { status } : {}),
    ...(consent ? { consent } : {}),
    ...(orderId ? { orderId } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
    ...(locationFilter ? { locationId: locationFilter } : {}),
    page,
    size: 30,
  };

  // Fetch hall of happiness data
  const query = useQuery(adminHallOfHappinessOptions(params));
  const photos = query.data?.content || [];
  const submissions = groupBySubmission(photos);

  // Location-scoped totals, independent of list search, filters and page.
  const countStatuses = ["PENDING_REVIEW", "APPROVED", "PUBLISHED", "REJECTED"];
  const counts = useQueries({ queries: countStatuses.map((countStatus) =>
    adminHallOfHappinessOptions({ ...(locationFilter ? { locationId: locationFilter } : {}), status: countStatus, page: 0, size: 1 })
  ) });
  const total = (i) => counts[i].isError || counts[i].data == null ? null : counts[i].data.totalElements;
  const stats = { pending: total(0), approved: total(1), published: total(2), rejected: total(3) };

  // Count active filters
  const activeFilterCount = [status, consent, locationFilter, fromDate, toDate, orderId].filter(
    Boolean
  ).length;

  // Refresh after mutations
  const refresh = () => { client.invalidateQueries({ queryKey: ["admin", "hall-of-happiness"] }); client.invalidateQueries({ queryKey: ["hall-of-happiness"] }); };

  // Photo actions (approve, reject, publish, unpublish, remove)
  const action = useMutation({
    mutationFn: ({ id, name }) => runHallPhotoAction(id, name),
    onSuccess: () => { refresh(); setSelectedSubmission(null); toast.success("Memory status updated"); },
    onError: (error, { name }) => {
      if (error.response?.data?.message === "photo_removed") {
        toast.warning("This photo has been removed. Refreshing...");
        setTimeout(() => {
          refresh();
          setSelectedSubmission(null);
        }, 500);
      } else {
        toast.error(`Failed to ${name} photo. Please try again.`);
      }
    },
  });

  // Edit photo metadata
  const edit = useMutation({
    mutationFn: ({ id, payload }) => updateAdminHallPhoto(id, payload),
    onSuccess: () => {
      refresh();
      setSelectedSubmission(null);
      toast.success("Changes saved.");
    },
    onError: (error) => {
      // Check if photo was removed
      if (error.response?.data?.message === "photo_removed") {
        toast.warning("This photo has been removed. Refreshing...");
        setTimeout(() => {
          refresh();
          setSelectedSubmission(null);
        }, 500);
      } else {
        toast.error("Failed to save changes. Please try again.");
      }
    },
  });

  // Explicit approved-only or published creation; server retains role and scope checks.
  const create = useMutation({
    mutationFn: (payload) => createCuratedHallPhoto(payload),
    onSuccess: (photo) => {
      toast.success(photo.status === "PUBLISHED" ? "Memory published" : "Memory saved as approved");
      refresh();
      setStatus("");
      setSearch("");
      setConsent("");
      setOrderId("");
      setFromDate("");
      setToDate("");
      setPage(0);
      setAddMemoryOpen(false);
    },
    onError: () => toast.error("Could not save this memory. Your form is retained."),
  });

  // Handle filter apply
  const handleApplyFilters = (newFilters) => {
    setStatus(newFilters.status);
    setConsent(newFilters.consent);
    setLocationFilter(newFilters.locationId);
    setFromDate(newFilters.fromDate);
    setToDate(newFilters.toDate);
    setOrderId(newFilters.orderId);
    setPage(0);
  };

  // Handle pagination
  const handleNextPage = () => {
    if (page + 1 < (query.data?.totalPages || 1)) {
      setPage((p) => p + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handlePrevPage = () => {
    if (page > 0) {
      setPage((p) => p - 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="admin-control-center hoh-admin-compact min-h-screen bg-[var(--cc-page)] pb-10 text-[var(--cc-text)]">
      {/* Compact Header */}
      <div className="sticky top-0 z-30 border-b border-[var(--cc-border)] bg-white">
        <div className="mx-auto max-w-[1400px] px-4 py-3 md:px-6">
          {/* Header Container - Responsive flex layout */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
            {/* Left Section: Back Button + Icon + Title/Subtitle */}
            <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
              {/* Back Button */}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggleSidebar}
                aria-label="Open admin navigation"
                className="shrink-0 text-[var(--cc-text)] hover:bg-[var(--cc-primary-light)] rounded-lg"
              >
                <SidebarIcon size={20} />
              </Button>

              {/* Icon - Heart in container */}
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--cc-primary-light)]">
                <HeartIcon size={18} weight="fill" className="text-[var(--cc-primary)]" />
              </div>

              {/* Title & Subtitle */}
              <div className="min-w-0 flex-1">
                <h1 className="text-lg font-bold leading-tight text-[var(--cc-text)] truncate whitespace-nowrap md:text-xl">
                  Wall of Happiness
                </h1>
                <p className="text-xs text-[var(--cc-secondary-text)] leading-tight hidden sm:block">
                  Memories & celebrations
                </p>
              </div>
            </div>

            {/* Right Section: Add Memory Button + More Menu */}
            <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-nowrap md:gap-3">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Select location"
                    className="min-w-0 flex-1 justify-between rounded-full border-[var(--cc-border)] bg-[var(--cc-page)] px-3 text-xs font-semibold text-[var(--cc-text)] md:w-56 md:flex-none"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {locationFilter ? <MapPin className="size-3.5 shrink-0" /> : <Globe className="size-3.5 shrink-0" />}
                      <span className="truncate">
                        {selectedLocation?.name || selectedLocation?.title || (canGlobal ? "All locations" : "Your locations")}
                      </span>
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-[min(22rem,calc(100vw-2rem))]">
                  <DropdownMenuItem
                    onSelect={() => {
                      setLocationFilter("");
                      setPage(0);
                    }}
                    className="gap-2"
                  >
                    <Globe className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{canGlobal ? "All locations" : "Your locations"}</span>
                    {!locationFilter && <Check className="size-4 shrink-0" />}
                  </DropdownMenuItem>
                  {locations.map((location) => {
                    const name = location.name || location.title || `Location ${location.id}`;
                    const selected = String(location.id) === String(locationFilter);
                    return (
                      <DropdownMenuItem
                        key={location.id}
                        onSelect={() => {
                          setLocationFilter(String(location.id));
                          setPage(0);
                        }}
                        className="gap-2"
                      >
                        <MapPin className="size-4 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        {selected && <Check className="size-4 shrink-0" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              {canGlobal && <label className="flex items-center gap-2 rounded-full border border-[var(--cc-border)] bg-[var(--cc-page)] px-2.5 py-2 text-xs font-semibold text-[var(--cc-text)] sm:px-3">
                <span className="text-[11px] leading-tight">Gallery<br/><span className="font-normal">{configLocation?.name || configLocation?.title || "Active location"}</span></span>
                <Switch
                  checked={configQuery.data?.enabled === true}
                  onCheckedChange={(enabled) => configMutation.mutate(enabled)}
                  disabled={!configLocationId || configQuery.isLoading || configQuery.isError || configMutation.isPending}
                  aria-label="Enable the Wall of Happiness on customer landing page"
                  className="data-[checked]:bg-[var(--cc-primary)]"
                />
              </label>}
              {/* Add Memory Button - Pill shaped */}
              <Button
                onClick={() => setAddMemoryOpen(true)}
                className="bg-[var(--cc-primary)] hover:bg-[var(--cc-primary-dark)] text-white font-medium rounded-full px-4 md:px-6 h-10 md:h-11 text-sm md:text-base whitespace-nowrap"
              >
                <PlusIcon size={16} weight="bold" />
                <span className="ml-1">Add</span>
              </Button>

              {/* More Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="More options"
                    className="text-[var(--cc-text)] hover:bg-[var(--cc-primary-light)] rounded-lg"
                  >
                    <DotsThreeVerticalIcon size={18} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
                    Scroll to Top
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate({ to: "/admin" })}>
                    Back to Admin
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="hoh-main mx-auto max-w-[1400px] space-y-3 px-3 py-3 md:px-6">
        {/* KPI Strip */}
        {!query.isLoading && (
          <div className="space-y-1"><p className="text-xs text-muted-foreground">Photo totals · {selectedLocation?.name || selectedLocation?.title || (canGlobal ? "All locations" : "Your accessible locations")}</p><KPIStrip stats={stats} /></div>
        )}

        {/* Hero Moment (Featured Published Memory) */}
        {!query.isLoading && submissions.length > 0 && (
          <HeroMoment
            submission={submissions.find(
              (s) => s.photos.some((p) => p.status === "PUBLISHED")
            )}
          />
        )}

        {/* Search & Filter Toolbar */}
        <SearchToolbar
          search={search}
          onSearchChange={(value) => { setSearch(value); setPage(0); }}
          onFilterClick={() => setFilterSheetOpen(true)}
          activeFilterCount={activeFilterCount}
        />

        {/* Quick Filter Pills - Only show if no active filters except status */}
        {!consent && !orderId && !fromDate && !toDate ? (
          <QuickFilterPills activeStatus={status} onStatusChange={(value) => { setStatus(value); setPage(0); }} />
        ) : null}

        {/* Memory Grid */}
        {query.isError ? (
          <div className="rounded-[16px] border border-[var(--cc-error)]/20 bg-[var(--cc-error-bg)] p-5 text-sm text-[var(--cc-error)]">
            Unable to load Wall of Happiness photos. Please try again.
          </div>
        ) : (
          <MemoryGrid
            submissions={submissions}
            isLoading={query.isLoading}
            onSelectSubmission={setSelectedSubmission}
            actionPending={action.isPending}
            onPublish={(photo) => { if (window.confirm("Confirm that this photo has permission to be shown in the customer gallery. Publish now?")) action.mutate({ id: photo.id, name: "publish" }); }}
            filtered={Boolean(search || status || consent || orderId || fromDate || toDate)}
            onClear={() => { setSearch(""); setStatus(""); setConsent(""); setOrderId(""); setFromDate(""); setToDate(""); setPage(0); }}
            onAdd={() => setAddMemoryOpen(true)}
          />
        )}

        {/* Pagination */}
        {!query.isLoading && submissions.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--cc-border)] pt-4">
            <span className="text-sm text-muted-foreground">
              Page {page + 1} of {query.data?.totalPages || 1} • Showing {photos.length} of {query.data?.totalElements || 0}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0 || query.isLoading}
                onClick={handlePrevPage}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page + 1 >= (query.data?.totalPages || 1) || query.isLoading}
                onClick={handleNextPage}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Filter Sheet */}
      <FilterSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        onApply={handleApplyFilters}
        filters={{ status, consent, locationId: locationFilter, fromDate, toDate, orderId }}
        locations={locations}
        canGlobal={canGlobal}
      />

      {/* Memory Detail View */}
      {selectedSubmission && (
        <MemoryDetailView
          open={!!selectedSubmission}
          onOpenChange={(isOpen) => !isOpen && setSelectedSubmission(null)}
          submission={selectedSubmission}
          onAction={action.mutate}
          onEdit={edit.mutate}
          actionPending={action.isPending || edit.isPending}
          locations={locations}
        />
      )}

      {/* Add Memory Flow */}
      <AddMemoryFlow
        open={addMemoryOpen}
        onOpenChange={setAddMemoryOpen}
        onCreated={(payload) => create.mutateAsync(payload)}
        locations={locations}
        activeLocationId={locationFilter || activeLocationId}
        canGlobal={canGlobal}
      />
    </div>
  );
}

// Helper: Group photos by submission
function groupBySubmission(photos) {
  const groups = new Map();
  photos.forEach((photo) => {
    const key = photo.submissionId ? `submission-${photo.submissionId}` : `photo-${photo.id}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        submissionId: photo.submissionId,
        sourceType: photo.sourceType,
        photos: [],
        customerName: photo.customerName,
        orderId: photo.orderId,
        eventType: photo.eventType,
        eventLabel: photo.eventLabel,
        eventDateTime: photo.eventDateTime,
        createdAt: photo.createdAt,
        consentStatus: photo.consentStatus,
      });
    }
    groups.get(key).photos.push(photo);
  });
  return Array.from(groups.values());
}
