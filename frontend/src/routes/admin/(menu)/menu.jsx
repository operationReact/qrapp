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
  patchMenuItemQuick,
  setItemCost,
  getMenuImageGenerationSummary,
} from "@/services/menu-service";
import { menuOptions } from "@/query/options/menu";
import { menuDishes } from "@/lib/customerHomePresentation";
import { useAuth } from "@/context/AuthContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { profitAfterCharges } from "@/lib/itemPricing";
import MenuStart from "@/components/admin/MenuStart";
import AdminMenuItem from "@/components/admin/AdminMenuItem";
import MenuItemEditModal from "@/components/MenuItemEditModal";
import { Button } from "@/components/ui/button";
import AdminMenuFilters from "@/components/admin/AdminMenuFilters";
import { RequestSheet } from "@/components/menu-reviews/RequestSheet";
import BulkAskSheet from "@/components/admin/BulkAskSheet";
import BulkCostEditSheet from "@/components/admin/BulkCostEditSheet";
import MissingImagesSheet from "@/components/admin/MissingImagesSheet";
import MenuImageBatchPanel from "@/components/admin/MenuImageBatchPanel";
import CategoriesScroll from "@/components/admin/CategoriesScroll";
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
  CurrencyInrIcon,
  ImageIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import "@/styles/menu-catalog-premium.css";

export const Route = createFileRoute("/admin/(menu)/menu")({
  component: function AdminMenuPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const search = useSearch({ strict: false });
    const { isAdmin, isSuperUser } = useAuth();
    const { activeLocationId } = useActiveLocation();
    const pricing = useItemPricing(activeLocationId);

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
    const [bulkCostOpen, setBulkCostOpen] = useState(false);
    const [askingItem, setAskingItem] = useState(null);
    const [adding, setAdding] = useState(false);
    const [missingImagesOpen, setMissingImagesOpen] = useState(false);
    const [filterSheetOpen, setFilterSheetOpen] = useState(false);
    const [brokenImageIds, setBrokenImageIds] = useState(() => new Set());

    const { data: menu = [], isLoading: loadingMenu } =
      useQuery({ ...menuOptions({ locationId: activeLocationId }), select: menuDishes });

    const { data: imageSummary = {} } = useQuery({
      queryKey: ["menu-image-generation-summary", activeLocationId],
      queryFn: () => getMenuImageGenerationSummary(activeLocationId),
      enabled: Boolean(activeLocationId),
      refetchInterval: 10000,
      staleTime: 10000,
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
    // Search, filters and photos have nothing to work on yet.
    const nothing = !loadingMenu && Boolean(activeLocationId) && totalItems === 0;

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

    const avgProfit = useMemo(() => {
      if (pricing.asksFirst) {
        const known = menu.map((m) => pricing.saved(m.id)?.targetProfitPercent).filter((profit) => profit != null).map(Number);
        return known.length ? Math.round(known.reduce((sum, profit) => sum + profit, 0) / known.length) : null;
      }
      const costed = menu.filter(
        (m) => m.estimatedCost != null && Number(m.estimatedCost) > 0 && Number(m.price) > 0,
      );
      if (!costed.length) return null;
      if (!pricing.terms) return null;
      // Profit compared with cost, the same measure each dish and the price editor use.
      const sum = costed.reduce((acc, m) => acc + profitAfterCharges(m.price, m.estimatedCost, pricing.gstRate(m.id), pricing.terms, pricing.saved(m.id)?.targetProfitPercent).percent, 0);
      return Math.round(sum / costed.length);
    }, [menu, pricing]);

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
      const haystack = [item.name, item.description, item.category?.name, item.tag?.name]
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
        return !item.imageUrl || brokenImageIds.has(item.id);
      }

      if (quickFilter === "AVAILABLE"   && !item.available) return false;
      if (quickFilter === "UNAVAILABLE" &&  item.available) return false;

      return true;
    });

    const activeFilterCount = useMemo(() => {
      let count = 0;
      if (selectedTags.length > 0) count += selectedTags.length;
      if (filters.showRecommended) count += 1;
      if (filters.isVeg !== null) count += 1;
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
          <MenuStart
            locationId={activeLocationId}
            items={totalItems}
            categories={allCategories.length}
            profit={avgProfit ?? undefined}
            loading={loadingMenu || !activeLocationId}
            asksFirst={pricing.asksFirst}
            onAdd={() => (pricing.asksFirst ? setAdding(true) : navigate({ to: "/admin/manage-menu" }))}
          />
        {!nothing && <>
        {/* ── Search ──────────────────────────────────────────────── */}
        <div className="bb-catalog-search">
            <InputGroup>
              <InputGroupInput
                placeholder="Search menu items" aria-label="Search menu items"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <InputGroupAddon>
                <MagnifyingGlassIcon />
              </InputGroupAddon>
            </InputGroup>
            <button type="button" className="bb-catalog-filter" onClick={() => setFilterSheetOpen(true)} aria-label="Filters">
              <FunnelIcon weight={activeFilterCount > 0 ? "fill" : "regular"} />
              {activeFilterCount > 0 && <i>{activeFilterCount > 9 ? "9+" : activeFilterCount}</i>}
            </button>
        </div>

        <div className="bb-catalog-health" aria-label="Catalog maintenance">
          <div className="bb-catalog-health-actions">
            <button type="button" className="bb-catalog-issue" onClick={()=>setBulkCostOpen(true)}><CurrencyInrIcon/>{missingCostCount > 0 ? <><strong>{missingCostCount}</strong> Missing costs</> : "Costs and profits"}</button>
            <button type="button" className="bb-catalog-issue" onClick={()=>setMissingImagesOpen(true)}><ImageIcon/>{totalMissingImageCount > 0 ? <><strong>{totalMissingImageCount}</strong> Missing images</> : "Photos"}</button>
          </div>
          <div className="bb-catalog-batch-line">
            <MenuImageBatchPanel compact locationId={activeLocationId} onOpen={()=>setMissingImagesOpen(true)}/>
          </div>
        </div>
        {/* CONTENT */}
        <div className="bb-catalog-list">
          <CategoriesScroll
            premium
            categories={allCategories}
            counts={categoryCounts}
            value={activeCategoryId}
            onChange={setActiveCategoryId}
          />

          <div className="bb-catalog-results"><span>{filteredItems.length} of {totalItems} items</span>{quickFilter!=="ALL"&&<button onClick={()=>setQuickFilter("ALL")}>Clear status filter</button>}</div>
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
                  terms={pricing.terms}
                  gstRate={pricing.gstRate(item.id)}
                  onEdit={() => setEditingItem(item)}
                  onDelete={handleDeleteConfirm}
                  onQuickUpdate={handleQuickUpdate}
                  onSetCost={handleSetCost}
                  promised={pricing.saved(item.id)?.targetProfitPercent}
                  priceHidden={pricing.asksFirst}
                  profitPercent={pricing.asksFirst ? pricing.saved(item.id)?.targetProfitPercent ?? undefined : undefined}
                  operatorCredit={pricing.operatorView ? pricing.saved(item.id)?.operatorCredit ?? null : undefined}
                  onAskChange={setAskingItem}
                  onImageError={(id) => setBrokenImageIds((previous) => {
                    if (previous.has(id)) return previous;
                    return new Set([...previous, id]);
                  })}
                  isUpdating={quickUpdateMutation.isPending}
                  isSavingCost={costMutation.isPending}
                />
              ))}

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
        </>}
        </section>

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

        {adding && <RequestSheet own={!pricing.operatorView} locationId={activeLocationId} onClose={() => setAdding(false)} />}
        {askingItem && <RequestSheet own={!pricing.operatorView} item={askingItem} profit={pricing.saved(askingItem.id)?.targetProfitPercent} locationId={activeLocationId} onClose={() => setAskingItem(null)} />}

        {pricing.asksFirst ? <BulkAskSheet open={bulkCostOpen} onOpenChange={setBulkCostOpen} items={menu} own={!pricing.operatorView} profitOf={(id) => pricing.saved(id)?.targetProfitPercent} /> : <BulkCostEditSheet
          open={bulkCostOpen}
          onOpenChange={setBulkCostOpen}
          items={menu}
          pricing={pricing}
        />}

        <MissingImagesSheet
          open={missingImagesOpen}
          onOpenChange={setMissingImagesOpen}
          items={menu}
          brokenImageIds={brokenImageIds}
        />

      </>
    );
  },
});
