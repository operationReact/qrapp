import {
  createFileRoute,
  Navigate,
  useLocation,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  deleteMenuItem,
  getDeletedMenuItems,
  patchMenuItemQuick,
  restoreMenuItem,
  setItemCost,
  generateMissingMenuImages,
  getMenuImageGenerationSummary,
} from "@/services/menu-service";
import { menuOptions } from "@/query/options/menu";
import { useAuth } from "@/context/AuthContext";
import AdminMenuItem from "@/components/admin/AdminMenuItem";
import MenuItemEditModal from "@/components/MenuItemEditModal";
import { Button } from "@/components/ui/button";
import AdminMenuFilters from "@/components/admin/AdminMenuFilters";
import BulkMenuUploadModal from "@/components/admin/BulkMenuUploadModal";
import BulkCostEditSheet from "@/components/admin/BulkCostEditSheet";
import MissingImagesSheet from "@/components/admin/MissingImagesSheet";
import CategoriesScroll from "@/components/admin/CategoriesScroll";
import CategoriesManageModal from "@/components/admin/CategoriesManageModal";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  CaretRightIcon,
  CurrencyInrIcon,
  ImageIcon,
  TagIcon,
  FunnelIcon,
  LegoIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersIcon,
  SparkleIcon,
  TrashIcon,
  UploadIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { ButtonGroup } from "@/components/ui/button-group";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import "@/styles/menu-catalog-premium.css";

export const Route = createFileRoute("/admin/(menu)/menu")({
  component: function AdminMenuPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const search = useSearch({ strict: false });
    const { isAdmin, isSuperUser } = useAuth();
    const { activeLocationId } = useActiveLocation();

    const initialAvailability = (() => {
      if (search.availability === "available") return "AVAILABLE";
      if (search.availability === "unavailable") return "UNAVAILABLE";
      if (search.available === "true") return "AVAILABLE";
      return "ALL";
    })();

    const [quickFilter, setQuickFilter] = useState(initialAvailability);
    const [searchInput, setSearchInput] = useState(() => search.q || "");
    const [searchQuery, setSearchQuery] = useState(() => search.q || "");
    const [activeCategoryId, setActiveCategoryId] = useState(
      () => search.activeCategory || "ALL",
    );
    const [selectedTags, setSelectedTags] = useState(
      () => search.tags?.split(",").filter(Boolean) || [],
    );
    const [filters, setFilters] = useState({
      showRecommended: search.recommended === "true",
      isVeg: search.veg === "true" ? true : null,
    });
    const queryClient = useQueryClient();
    const [editingItem, setEditingItem] = useState(null);
    const [bulkUploadOpen, setBulkUploadOpen] = useState(false);
    const [bulkCostOpen, setBulkCostOpen] = useState(false);
    const [missingImagesOpen, setMissingImagesOpen] = useState(false);
    const [filterSheetOpen, setFilterSheetOpen] = useState(false);
    const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
    const [toolsOpen, setToolsOpen] = useState(false);
    const [toolsView, setToolsView] = useState("menu"); // "menu" | "trash"
    const [imageBatchActive, setImageBatchActive] = useState(false);
    const [brokenImageIds, setBrokenImageIds] = useState(() => new Set());

    const openToolsMenu  = () => { setToolsView("menu");  setToolsOpen(true); };
    const openTrashView  = () => { setToolsView("trash"); setToolsOpen(true); };
    const handleToolsClose = (open) => {
      setToolsOpen(open);
      if (!open) setTimeout(() => setToolsView("menu"), 300);
    };

    const { data: menu = [], isLoading: loadingMenu } =
      useQuery(menuOptions({ locationId: activeLocationId }));

    const {
      data: deletedItems = [],
      isLoading: loadingDeleted,
      isFetching: fetchingDeleted,
    } = useQuery({
      queryKey: ["menu-deleted", activeLocationId],
      queryFn: () => getDeletedMenuItems(activeLocationId),
      enabled: Boolean(activeLocationId),
      staleTime: 30_000,
    });

    const { data: imageSummary = {} } = useQuery({
      queryKey: ["menu-image-generation-summary", activeLocationId],
      queryFn: () => getMenuImageGenerationSummary(activeLocationId),
      enabled: Boolean(activeLocationId),
      refetchInterval: imageBatchActive ? 2000 : false,
      staleTime: imageBatchActive ? 0 : 30_000,
    });

    const generateMissingImagesMutation = useMutation({
      mutationFn: () => generateMissingMenuImages(activeLocationId, 3),
      onSuccess: (data) => {
        if (data.requested > 0) {
          setImageBatchActive(true);
          toast.success(`Started image generation for ${data.requested} menu item${data.requested === 1 ? "" : "s"}.`);
          queryClient.invalidateQueries({ queryKey: ["menu-image-generation-summary", activeLocationId] });
        } else {
          toast.info("No missing menu images are waiting to be generated.");
        }
      },
      onError: (err) => {
        toast.error(err?.response?.data?.message || "Unable to start image generation.");
      },
    });

    useEffect(() => {
      if (!imageBatchActive) return undefined;
      const timeout = window.setTimeout(() => setImageBatchActive(false), 30_000);
      return () => window.clearTimeout(timeout);
    }, [imageBatchActive]);

    const restoreMutation = useMutation({
      mutationFn: (id) => restoreMenuItem(id, activeLocationId),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
        queryClient.invalidateQueries({ queryKey: ["menu-deleted", activeLocationId] });
        toast.success("Item restored successfully");
      },
      onError: (err) => {
        toast.error(
          err?.response?.data?.message ||
            err?.message ||
            "Failed to restore item",
        );
      },
    });

    useEffect(() => {
      const t = setTimeout(() => setSearchQuery(searchInput), 300);
      return () => clearTimeout(t);
    }, [searchInput]);

    useEffect(() => {
      const params = {};
      if (searchQuery) params.q = searchQuery;
      if (activeCategoryId && activeCategoryId !== "ALL")
        params.activeCategory = activeCategoryId;
      if (selectedTags.length) params.tags = selectedTags.join(",");
      if (filters.showRecommended) params.recommended = "true";
      if (filters.isVeg === true) params.veg = "true";
      if (quickFilter === "AVAILABLE") params.availability = "available";
      if (quickFilter === "UNAVAILABLE") params.availability = "unavailable";
      navigate({ search: params, replace: true });
    }, [
      searchQuery,
      activeCategoryId,
      selectedTags,
      filters,
      quickFilter,
      navigate,
    ]);

    const allCategories = useMemo(
      () =>
        [
          ...new Set(menu.map((item) => item.category?.name).filter(Boolean)),
        ].sort(),
      [menu],
    );

    const allTags = useMemo(
      () =>
        [...new Set(menu.map((item) => item.tag?.name).filter(Boolean))].sort(),
      [menu],
    );

    const totalItems = menu.length;

    useEffect(() => {
      setBrokenImageIds(new Set());
    }, [activeLocationId, menu]);

    const missingCostCount = useMemo(
      () => menu.filter((m) => m.available && m.estimatedCost == null).length,
      [menu],
    );

    const missingImageCount = useMemo(
      () => menu.filter((m) => !m.imageUrl || brokenImageIds.has(m.id)).length,
      [menu, brokenImageIds],
    );
    const totalMissingImageCount = Math.max(
      missingImageCount,
      Number.isFinite(Number(imageSummary.missing)) ? Number(imageSummary.missing) : 0,
    );

    const avgMargin = useMemo(() => {
      const costed = menu.filter(
        (m) => m.estimatedCost != null && Number(m.estimatedCost) > 0 && Number(m.price) > 0,
      );
      if (!costed.length) return null;
      const sum = costed.reduce((acc, m) => {
        return acc + ((Number(m.price) - Number(m.estimatedCost)) / Number(m.price)) * 100;
      }, 0);
      return Math.round(sum / costed.length);
    }, [menu]);

    const categoryCounts = useMemo(() => {
      const counts = { ALL: totalItems };
      for (const item of menu) {
        const name = item.category?.name;
        if (!name) continue;
        counts[name] = (counts[name] ?? 0) + 1;
      }
      return counts;
    }, [menu, totalItems]);

    const deleteMutation = useMutation({
      mutationFn: (id) => deleteMenuItem(id, activeLocationId),
      onSuccess: () => {
        toast.success("Item moved to Trash");
      },
      onError: (err) => {
        toast.error(
          err?.response?.data?.message ||
            err?.response?.data ||
            err?.message ||
            "Failed to delete menu item",
        );
      },
      onSettled: () => {
        queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
        queryClient.invalidateQueries({ queryKey: ["menu-deleted", activeLocationId] });
      },
    });

    const quickUpdateMutation = useMutation({
      mutationFn: ({ id, patch }) => patchMenuItemQuick(id, patch, activeLocationId),
      onSuccess: (_, { patch }) => {
        if (Object.prototype.hasOwnProperty.call(patch, "available")) {
          toast.success(patch.available ? "Item available on menu" : "Item hidden from menu");
        } else if (Object.prototype.hasOwnProperty.call(patch, "recommended")) {
          toast.success(patch.recommended ? "Marked as Recommended" : "Removed from Recommended");
        } else if (Object.prototype.hasOwnProperty.call(patch, "isVeg")) {
          toast.success(patch.isVeg ? "Marked as Veg" : "Marked as Non-Veg");
        }
        queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      },
      onError: (err, { patch }) => {
        const data = err?.response?.data;
        if (data?.error === "MISSING_ESTIMATED_COST") {
          toast.error("Set an estimated cost before making this item live.");
        } else {
          toast.error(
            data?.message || data || err?.message || "Update failed",
          );
        }
      },
    });

    const costMutation = useMutation({
      mutationFn: ({ id, estimatedCost }) => setItemCost(id, estimatedCost, activeLocationId),
      onSuccess: (_, { estimatedCost }) => {
        toast.success(
          estimatedCost != null
            ? `Cost price saved as ₹${Number(estimatedCost).toFixed(0)}`
            : "Cost price cleared",
        );
        queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
      },
      onError: (err) => {
        toast.error(
          err?.response?.data?.message ||
            err?.response?.data ||
            err?.message ||
            "Failed to save cost",
        );
      },
    });

    const handleSetCost = (item, estimatedCost) => {
      costMutation.mutate({ id: item.id, estimatedCost });
    };

    const handleEditSuccess = () => {
      setEditingItem(null);
      queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
    };

    const handleDeleteConfirm = (item) => {
      deleteMutation.mutate(item.id);
    };

    const handleQuickUpdate = (patch, item) => {
      quickUpdateMutation.mutate({ id: item.id, patch });
    };

    const handleClearAll = () => {
      setSearchInput("");
      setSearchQuery("");
      setActiveCategoryId("ALL");
      setSelectedTags([]);
      setFilters({ showRecommended: false, isVeg: null });
      setQuickFilter("ALL");
      navigate({ search: {}, replace: true });
    };

    const selectedCategories = useMemo(
      () => (activeCategoryId === "ALL" ? [] : [activeCategoryId]),
      [activeCategoryId],
    );

    const filteredItems = menu.filter((item) => {
      const haystack = [item.name, item.description, item.category, item.tag]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (
        searchQuery.trim() &&
        !haystack.includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }

      if (
        selectedCategories.length > 0 &&
        !selectedCategories.includes(item.category?.name)
      ) {
        return false;
      }

      if (selectedTags.length > 0 && !selectedTags.includes(item.tag?.name)) {
        return false;
      }

      if (filters.showRecommended && !item.recommended) {
        return false;
      }

      if (filters.isVeg !== null) {
        const itemIsVeg =
          item.isVeg === true ||
          item.isVeg === "true" ||
          item.isVeg === 1 ||
          item.isVeg === "1";
        if (itemIsVeg !== filters.isVeg) {
          return false;
        }
      }

      // MISSING_COST quick-filter
      if (quickFilter === "MISSING_COST") {
        return item.available && item.estimatedCost == null;
      }

      // MISSING_IMAGE quick-filter
      if (quickFilter === "MISSING_IMAGE") {
        return !item.imageUrl;
      }

      if (quickFilter === "AVAILABLE"   && !item.available) return false;
      if (quickFilter === "UNAVAILABLE" &&  item.available) return false;

      return true;
    });

    const activeFilterCount = useMemo(() => {
      let count = 0;
      if (selectedTags.length > 0) count += selectedTags.length;
      if (filters.showRecommended) count += 1;
      if (filters.isVeg === true) count += 1;
      return count;
    }, [selectedTags, filters]);

    if (!isAdmin && !isSuperUser) {
      return (
        <Navigate to={"/login"} replace state={{ from: location.pathname }} />
      );
    }



    return (
      <>
        <section className="bb-catalog" aria-label="Menu catalog">
          <div className="bb-catalog-toolbar">
            <div className="bb-catalog-metrics">
              <span className="bb-catalog-stat"><LegoIcon aria-hidden="true" /><span>Items</span><strong>{totalItems}</strong></span>
              <span className="bb-catalog-stat"><TagIcon aria-hidden="true" /><span>Categories</span><strong>{allCategories.length}</strong></span>
            </div>
            <div className="bb-catalog-actions">
              <button type="button" className="bb-catalog-primary" onClick={() => navigate({ to: "/admin/manage-menu" })}>
                <PlusIcon weight="bold" aria-hidden="true" /> Add Item
              </button>
              <button type="button" className="bb-catalog-secondary" onClick={openToolsMenu}>
                <SlidersIcon aria-hidden="true" /> Tools
              </button>
            </div>
          </div>
          {(avgMargin != null || deletedItems.length > 0) && (
            <div className="bb-catalog-extra">
              {avgMargin != null && (
                <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${avgMargin >= 50 ? "bg-emerald-50 text-emerald-700" : avgMargin >= 25 ? "bg-yellow-50 text-yellow-700" : "bg-red-50 text-red-600"}`}>Avg Margin {avgMargin}%</span>
              )}
              {deletedItems.length > 0 && (
                <button type="button" className="bb-catalog-stat" onClick={openTrashView}><TrashIcon aria-hidden="true" /> Trash <strong>{deletedItems.length}</strong></button>
              )}
            </div>
          )}

        {/* ── Search ──────────────────────────────────────────────── */}
        <div className="bb-catalog-search">
          <ButtonGroup className="w-full">
            <InputGroup className="h-10 flex-1 min-w-0">
              <InputGroupInput
                placeholder="Search menu items…" aria-label="Search menu items"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <InputGroupAddon>
                <MagnifyingGlassIcon />
              </InputGroupAddon>
            </InputGroup>
            <Button
              variant="outline"
              size="icon-md"
              onClick={() => setFilterSheetOpen(true)}
              className="relative shrink-0"
              aria-label="Filters"
            >
              <FunnelIcon weight={activeFilterCount > 0 ? "fill" : "regular"} />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[10px] size-4 rounded-full flex items-center justify-center font-bold">
                  {activeFilterCount > 9 ? "9+" : activeFilterCount}
                </span>
              )}
            </Button>
          </ButtonGroup>
        </div>

        {/* Compact catalog health actions */}
        {(missingCostCount > 0 || totalMissingImageCount > 0) && (
          <div className="bb-catalog-health">
            <div className="bb-catalog-health-heading">
              <WarningCircleIcon weight="fill" aria-hidden="true" />
              <strong>{missingCostCount + totalMissingImageCount} issues need attention</strong>
            </div>
            <div className="bb-catalog-health-actions">
              {missingCostCount > 0 && (
                <button type="button" className="bb-catalog-issue" onClick={() => setBulkCostOpen(true)} title="Set missing costs">
                  <CurrencyInrIcon aria-hidden="true" /><strong>{missingCostCount}</strong> missing costs
                </button>
              )}
              {totalMissingImageCount > 0 && (
                <>
                  <button type="button" className="bb-catalog-issue" onClick={() => setMissingImagesOpen(true)} title="Manage missing images">
                    <ImageIcon aria-hidden="true" /><strong>{totalMissingImageCount}</strong> missing images
                  </button>
                  <button type="button" className="bb-catalog-primary bb-catalog-generate"
                    disabled={generateMissingImagesMutation.isPending || imageSummary.processing > 0}
                    onClick={() => generateMissingImagesMutation.mutate()}>
                    <SparkleIcon aria-hidden="true" />
                    {generateMissingImagesMutation.isPending ? "Starting…" : imageSummary.processing > 0
                      ? imageSummary.processing + " processing" : "Generate next 3"}
                  </button>
                  {(imageSummary.completed != null || imageSummary.failed != null) && (
                    <span className="bb-catalog-progress" role="status">
                      {imageSummary.completed || 0} completed · {imageSummary.failed || 0} failed
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* CONTENT */}
        <div className="bb-catalog-list">
          <CategoriesScroll
            premium
            categories={allCategories}
            counts={categoryCounts}
            value={activeCategoryId}
            onChange={setActiveCategoryId}
          />

          <div className="bb-catalog-grid">
            {loadingMenu &&
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[104px] bg-muted/60 rounded-lg animate-pulse"
                />
              ))}

            {!loadingMenu &&
              filteredItems.map((item) => (
                <AdminMenuItem
                  key={item.id}
                  item={item}
                  onEdit={() => setEditingItem(item)}
                  onDelete={handleDeleteConfirm}
                  onQuickUpdate={handleQuickUpdate}
                  onSetCost={handleSetCost}
                  onImageError={(id) => setBrokenImageIds((previous) => {
                    if (previous.has(id)) return previous;
                    return new Set([...previous, id]);
                  })}
                  isUpdating={quickUpdateMutation.isPending}
                  isSavingCost={costMutation.isPending}
                />
              ))}

            {!loadingMenu && menu.length === 0 && (
              <Empty className="border col-span-full border-dashed border-border bg-card py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SparkleIcon size={20} weight="fill" />
                  </EmptyMedia>
                  <EmptyTitle>No Items Found!</EmptyTitle>
                  <EmptyDescription>
                    Get started by creating your first menu item.
                  </EmptyDescription>
                </EmptyHeader>
                <Button
                  onClick={() => navigate({ to: "/admin/manage-menu" })}
                  variant="outline"
                  className="border-border!"
                >
                  <PlusIcon data-icon="inline-start" />
                  Create Menu Item
                </Button>
              </Empty>
            )}

            {!loadingMenu && menu.length > 0 && filteredItems.length === 0 && (
              <Empty className="border col-span-full border-dashed border-border bg-card py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MagnifyingGlassIcon size={20} weight="bold" />
                  </EmptyMedia>
                  <EmptyTitle>No Matching Items!</EmptyTitle>
                  <EmptyDescription>
                    Try adjusting your search or filters.
                  </EmptyDescription>
                </EmptyHeader>
                <Button
                  onClick={handleClearAll}
                  variant="outline"
                  className="border-border!"
                >
                  Clear Filters
                </Button>
              </Empty>
            )}
          </div>
        </div>

        </section>

        {/* ── Unified Tools / Trash Drawer ─────────────────────── */}
        <Drawer open={toolsOpen} onOpenChange={handleToolsClose}>
          <DrawerContent className="bb-catalog-tools max-h-[85dvh] flex flex-col">

            {toolsView === "menu" ? (
              /* ── Tools menu view ── */
              <>
                <DrawerHeader className="bb-catalog-tools-header">
                  <div className="bb-catalog-tool-icon"><SlidersIcon aria-hidden="true" /></div>
                  <div>
                    <DrawerTitle className="text-lg font-bold">Menu Tools</DrawerTitle>
                    <DrawerDescription className="text-xs">Manage your catalog in one place.</DrawerDescription>
                  </div>
                </DrawerHeader>
                <div className="bb-catalog-tool-list">
                  {[
                    { title: "Manage Categories", description: "Create and manage menu categories", Icon: LegoIcon, action: () => { setToolsOpen(false); setCategoriesModalOpen(true); } },
                    { title: "Bulk Upload", description: "Add or update multiple items at once", Icon: UploadIcon, action: () => { setToolsOpen(false); setBulkUploadOpen(true); } },
                    { title: "Trash", description: "View and restore deleted menu items", Icon: TrashIcon, action: () => setToolsView("trash"), count: deletedItems.length },
                  ].map(({title, description, Icon, action, count}) => (
                    <button key={title} type="button" className="bb-catalog-tool" onClick={action}>
                      <span className="bb-catalog-tool-icon"><Icon aria-hidden="true" /></span>
                      <span className="bb-catalog-tool-copy"><strong>{title}</strong><small>{description}</small></span>
                      {count > 0 && <span className="bb-catalog-tool-count">{count}</span>}
                      <CaretRightIcon className="bb-catalog-tool-chevron" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className="bb-catalog-tools-footer">
                  <DrawerClose asChild>
                    <button type="button" className="bb-catalog-secondary">Close</button>
                  </DrawerClose>
                </div>
              </>
            ) : (
              /* ── Trash view ── */
              <>
                <DrawerHeader className="border-b shrink-0">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setToolsView("menu")}
                      className="p-1 -ml-1 rounded-lg hover:bg-muted transition-colors"
                      aria-label="Back to tools"
                    >
                      <ArrowLeftIcon className="size-4 text-muted-foreground" />
                    </button>
                    <div className="flex items-center gap-2">
                      <DrawerTitle>Trash</DrawerTitle>
                      {deletedItems.length > 0 && (
                        <span className="bg-zinc-200 text-zinc-600 text-xs font-semibold rounded-full px-2 py-0.5">
                          {deletedItems.length}
                        </span>
                      )}
                    </div>
                  </div>
                  <DrawerDescription>
                    Restore items to make them available again.
                  </DrawerDescription>
                </DrawerHeader>

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
                  {(loadingDeleted || fetchingDeleted) && deletedItems.length === 0 && (
                    <div className="px-4 py-3 space-y-2">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="h-14 rounded-lg bg-zinc-100 animate-pulse" />
                      ))}
                    </div>
                  )}
                  {!loadingDeleted && !fetchingDeleted && deletedItems.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-16 gap-2 text-zinc-400">
                      <TrashIcon className="size-8 opacity-30" />
                      <p className="text-sm">Trash is empty</p>
                    </div>
                  )}
                  {deletedItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50 active:bg-zinc-100 transition-colors"
                    >
                      <div className="size-11 rounded-lg bg-zinc-100 shrink-0 overflow-hidden">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} className="size-full object-cover opacity-50" />
                        ) : (
                          <div className="size-full flex items-center justify-center text-xl">🍽️</div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-zinc-400 line-through truncate">{item.name}</p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">{item.categoryName ?? "No category"}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 gap-1.5 text-xs border-zinc-200 hover:border-green-400 hover:text-green-700 hover:bg-green-50"
                        disabled={restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate(item.id)}
                      >
                        <ArrowCounterClockwiseIcon className="size-3.5" />
                        Restore
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="shrink-0 px-4 py-3 border-t">
                  <DrawerClose asChild>
                    <Button variant="outline" className="w-full">Done</Button>
                  </DrawerClose>
                </div>
              </>
            )}

          </DrawerContent>
        </Drawer>

        <AdminMenuFilters
          open={filterSheetOpen}
          onOpenChange={setFilterSheetOpen}
          searchQuery={searchInput}
          onSearchChange={setSearchInput}
          selectedCategories={selectedCategories}
          onCategoriesChange={(cats) => {
            setActiveCategoryId(cats[0] ?? "ALL");
          }}
          selectedTags={selectedTags}
          onTagsChange={setSelectedTags}
          filters={{
            showRecommended: filters.showRecommended,
            showAvailable: quickFilter === "AVAILABLE",
            isVeg: filters.isVeg,
          }}
          onFiltersChange={(next) => {
            setFilters({
              showRecommended: next.showRecommended,
              isVeg: next.isVeg,
            });
            if (next.showAvailable) setQuickFilter("AVAILABLE");
            else if (quickFilter === "AVAILABLE") setQuickFilter("ALL");
          }}
          allCategories={allCategories}
          allTags={allTags}
          onClearAll={handleClearAll}
        />

        <MenuItemEditModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSuccess={handleEditSuccess}
        />

        <BulkMenuUploadModal
          open={bulkUploadOpen}
          onClose={() => setBulkUploadOpen(false)}
          onSuccess={() => {
            setBulkUploadOpen(false);
            queryClient.invalidateQueries({ queryKey: ["menu", activeLocationId] });
          }}
        />

        <BulkCostEditSheet
          open={bulkCostOpen}
          onOpenChange={setBulkCostOpen}
          items={menu}
        />

        <MissingImagesSheet
          open={missingImagesOpen}
          onOpenChange={setMissingImagesOpen}
          items={menu}
          brokenImageIds={brokenImageIds}
        />

        <CategoriesManageModal
          open={categoriesModalOpen}
          onOpenChange={setCategoriesModalOpen}
        />
      </>
    );
  },
});
