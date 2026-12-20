import { isPreOrderOnly } from "@/lib/preOrderFlow";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { menuOptions, categoriesOptions } from "@/query/options/menu";
import CustomerStorefrontHeader from "@/components/home/CustomerStorefrontHeader";
import { useIsMobile } from "@/hooks/use-mobile";
import CategoryTabs from "../components/CategoryTabs";
import MenuItemCard from "../components/MenuItemCard";
import { usePreferences } from "@/context/PreferencesContext";
import MobileMenu from "../components/shared/MobileMenu";
import { useLocation } from "@tanstack/react-router";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import ImmersiveHomeHero from "@/components/home/ImmersiveHomeHero";
import HomeCampaignRails from "@/components/home/HomeCampaignRails";
import HallOfHappinessSection from "@/components/HallOfHappinessSection";
import HomeMrpProductsSection from "@/components/home/HomeMrpProductsSection";
import LocationLandingPage from "@/components/home/LocationLandingPage";
import { useAuth } from "@/context/AuthContext";

import SocialLocationDialog from "@/components/home/SocialLocationDialog";
import React from "react";
import "@/styles/customer-storefront.css";
import "@/styles/storefront-experience.css";
import "@/styles/premium-home.css";
import "@/styles/unified-home-canvas.css";
import { mealPeriod, prioritizeForPeriod } from "@/lib/storefrontExperience";
import { baseURL } from "@/services";
import { BowlFoodIcon, CaretRightIcon } from "@phosphor-icons/react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { buildPageHead, buildWebSiteSchema } from "@/content/companyInfo";

export const Route = createFileRoute("/")({
  head: () =>
    buildPageHead({
      title: "BRO & BRO Food Court",
      description:
        "BRO & BRO Food Court is a technology-enabled food destination for corporate communities.",
      path: "/",
      breadcrumbs: [{ name: "Home", path: "/" }],
      schemas: [buildWebSiteSchema()],
    }),
  component: HomeEntry,
});

// Keep the former public landing intact for an easy future restoration.
const SHOW_LOCATION_LANDING_ON_ENTRY = false;

// Public entry is the menu; authentication is required only for protected actions.
function HomeEntry() {
  const { authInitialized } = useAuth();
  if (!authInitialized) return <main role="status">Loading…</main>;
  return <MenuPage />;
}

function MenuPage() {
  const isMobile = useIsMobile();
  const { socialIdentity } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [period, setPeriod] = useState(()=>mealPeriod());
  const homeRef = useRef(null);
  useEffect(()=>{
    const refresh=()=>setPeriod(previous=>{const next=mealPeriod();return previous.key===next.key?previous:next;});
    const timer=window.setInterval(refresh,60000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  const { hash, search } = useLocation();
  const legacyLocationLanding = SHOW_LOCATION_LANDING_ON_ENTRY || search?.view === "locations";
  const router = useRouter();
  const navigate = useNavigate();
  const {
    activeLocationId,
    availableLocations,
    setActiveLocation,
    clearActiveLocation,
    isLoading: locationsLoading,
  } = useActiveLocation();

  const [orderingLocationRequested, setOrderingLocationRequested] = useState(false);
  // Preview only: never persist this catalogue location or use it for cart/checkout.
  const previewLocation = !activeLocationId && !socialIdentity ? availableLocations.filter(l => l.id != null && l.active !== false && l.isActive !== false).slice().sort((a,b) => String(a.name || a.id).localeCompare(String(b.name || b.id)))[0] : null;
  const catalogueLocationId = activeLocationId || previewLocation?.id;
  const requestOrderingLocation = !activeLocationId ? () => setOrderingLocationRequested(true) : undefined;
  const availableLocationsRef = useRef(availableLocations);
  const activeLocationIdRef = useRef(activeLocationId);
  useEffect(() => {
    availableLocationsRef.current = availableLocations;
    activeLocationIdRef.current = activeLocationId;
  }, [availableLocations, activeLocationId]);

  const handleLocationSelect = (location) => {
    setOrderingLocationRequested(false);
    setActiveLocation(location);
    navigate({ to: "/", search: {}, state: { menuLocationId: location.id } });
  };

  useEffect(() => {
    let previousState = router.state.location.state;
    return router.history.subscribe(({ location: next, action }) => {
      const leavingMenu = previousState?.menuLocationId;
      previousState = next.state;
      if (next.pathname !== "/") return;
      if (action.type === "BACK" && leavingMenu) {
        clearActiveLocation();
        return;
      }
      const selectedId = next.state?.menuLocationId;
      if (selectedId && String(selectedId) !== String(activeLocationIdRef.current)) {
        const location = availableLocationsRef.current.find((item) => String(item.id) === String(selectedId));
        if (location) setActiveLocation(location);
      }
    });
  }, [router, clearActiveLocation, setActiveLocation]);

  const category = decodeURIComponent(hash) || "All";

  
  const { preferences, setPreferences } = usePreferences();
  // Mobile supports only all food / Veg. Reset a desktop-only Non-Veg
  // preference when entering the compact mobile storefront.
  const vegFilter = isMobile && preferences.segmentedFilter === "nonveg" ? "all" : preferences.segmentedFilter;
  useEffect(()=>{
    if(isMobile && preferences.segmentedFilter === "nonveg"){
      setPreferences(previous=>({...previous,segmentedFilter:"all"}));
    }
  },[isMobile,preferences.segmentedFilter,setPreferences]);
  const handleSegmentedFilterChange = (value) => {
    setPreferences({ segmentedFilter: value });
  };

  const opts = {};
  if (vegFilter === "veg") opts.isVeg = true;
  if (vegFilter === "nonveg") opts.isVeg = false;

  const {
    data: menu,
    isLoading: loading,
    isError: offline,
    refetch: fetchMenu,
  } = useQuery(menuOptions({ ...opts, locationId: catalogueLocationId }));

  const { data: categoriesData } = useQuery(categoriesOptions(catalogueLocationId || null));

  useEffect(()=>{
    const root=homeRef.current;
    if(!root || !window.IntersectionObserver || window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add("bb-live-revealed");observer.unobserve(entry.target);}
    },{threshold:.12});
    root.querySelectorAll(".customer-menu-slide,.bb-store-community,.bb-store-snacks").forEach(el=>{
      if(!el.classList.contains("bb-live-revealed"))observer.observe(el);
    });
    return ()=>observer.disconnect();
  },[activeLocationId,menu,vegFilter,searchQuery]);
  useEffect(()=>{
    const menuEl=homeRef.current?.querySelector(".bb-store-menu");
    if(!menuEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    menuEl.classList.remove("bb-live-filter-change");
    const frame=requestAnimationFrame(()=>menuEl.classList.add("bb-live-filter-change"));
    return ()=>cancelAnimationFrame(frame);
  },[vegFilter,searchQuery]);

  useEffect(() => {
    if (!hash || loading) return;
    document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, loading]);

  const categories = useMemo(() => {
    const unique = new Map();
    for (const categoryItem of categoriesData || []) {
      const name = (categoryItem?.name || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!unique.has(key)) unique.set(key, categoryItem);
    }
    return Array.from(unique.values());
  }, [categoriesData]);

  const menuItems = menu || [];
  // Category artwork uses approved category photos first, otherwise a real
  // photo from a visible product in this category and location.

  const categoriesWithItems = useMemo(() => {
    const populated = new Set(
      (menu || []).map((item) => (item.category?.name || "").trim().toLowerCase()).filter(Boolean),
    );
    return categories.filter((category) => populated.has(category.name.trim().toLowerCase())).map(category=>{
      if(category.imageUrl)return category;
      const photo=(menu||[]).find(item=>item.category?.name?.trim().toLowerCase()===category.name.trim().toLowerCase() && item.imageUrl && ![false,"false",0,"0"].includes(item.available) && item.stockStatus!=="OUT_OF_STOCK")?.imageUrl;
      return photo?{...category,imageUrl:photo.startsWith("http")?photo:`${baseURL}${photo}`} : category;
    });
  }, [categories, menu]);

  if (!activeLocationId) {
    if (legacyLocationLanding) {
      return <><LocationLandingPage locations={availableLocations} onSelect={handleLocationSelect}/><SocialLocationDialog onSelect={handleLocationSelect}/></>;
    }
    // A persisted selection is only considered valid after the current
    // public location query resolves. Do not bounce returning users to login.
    const savedLocation = (() => { try { return JSON.parse(localStorage.getItem("active-location") || "null")?.selectedByUser === true; } catch { return false; } })();
    if (locationsLoading && savedLocation) {
      return <main className="grid min-h-[60vh] place-items-center" role="status">Loading your food court…</main>;
    }
    // Preserve the existing social account onboarding confirmation flow.
    if (socialIdentity) return <main className="min-h-dvh bg-background"><SocialLocationDialog required onSelect={handleLocationSelect}/></main>;
    // A first-time visitor can browse without a selected ordering location.
  }

  const getCategoryName = (item) => item.category?.name || "";
  const getTagName = (item) => item.tag?.name || "";

  const filtered = menuItems.filter((item) => {
    if (isPreOrderOnly(item)) return false;
    const isVeg =
      item.isVeg === true ||
      item.isVeg === "true" ||
      item.isVeg === 1 ||
      item.isVeg === "1";
    const haystack = [
      item.name,
      item.description,
      getCategoryName(item),
      getTagName(item),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (vegFilter === "veg" && !isVeg) return false;
    if (vegFilter === "nonveg" && isVeg) return false;
    if (
      searchQuery.trim() &&
      !haystack.includes(searchQuery.trim().toLowerCase())
    )
      return false;
    return true;
  });

  const groups = filtered.reduce((acc, item) => {
    const categoryName = getCategoryName(item) || "Specials";
    if (acc[categoryName]) {
      acc[categoryName].push(item);
    } else {
      acc[categoryName] = [item];
    }
    return acc;
  }, {});
  // Discovery uses real available menu items, not fabricated bestseller flags,
  // offer prices or a hard-coded menu from the visual concept.
  const availableForDiscovery = filtered.filter(item =>
    ![false, "false", 0, "0"].includes(item.available) &&
    item.stockStatus !== "OUT_OF_STOCK" && !isPreOrderOnly(item));
  const isSnack = item => /snack|sandwich|beverage|drink|juice|coffee|tea|biscuit|bakery|cake/i.test(getCategoryName(item));
  const isBestseller = item => item.tag?.name?.toLowerCase() === "bestseller";
  const discoveryPool = prioritizeForPeriod([...availableForDiscovery].sort((a,b)=>Number(isBestseller(b))-Number(isBestseller(a)) || Number(isSnack(a))-Number(isSnack(b))),period).sort((a,b)=>Number(Boolean(b.imageUrl))-Number(Boolean(a.imageUrl)));
  const snackItems = availableForDiscovery.filter(isSnack).slice(0,3);
  const featuredItems = [];
  const featuredIds = new Set();
  const featuredCategories = new Set();
  for (const item of discoveryPool) {
    const key = getCategoryName(item);
    if (featuredCategories.has(key)) continue;
    featuredCategories.add(key);
    featuredIds.add(String(item.id));
    featuredItems.push(item);
    if (featuredItems.length === 8) break;
  }
  for (const item of discoveryPool) {
    if (featuredItems.length === 8) break;
    if (!featuredIds.has(String(item.id))) {
      featuredIds.add(String(item.id));
      featuredItems.push(item);
    }
  }

  const storefrontHeader = <CustomerStorefrontHeader search={searchQuery} onSearch={setSearchQuery} vegFilter={vegFilter} onVegFilterChange={handleSegmentedFilterChange} categories={categoriesWithItems} activeCategory={category}/>;
  return (
    <div ref={homeRef} className="page-shell customer-home-compact bb-storefront bb-premium-home bb-unified-home" data-meal-period={period.key}>
      {!isMobile && storefrontHeader}
      <MobileMenu storefront />
      <SocialLocationDialog onSelect={handleLocationSelect} requested={orderingLocationRequested && !activeLocationId} onDismiss={() => setOrderingLocationRequested(false)}/>
      {offline && (
        <div className="container-premium py-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            <p className="font-medium">We’re having trouble loading the latest menu.</p>
            <p className="mt-1 text-xs text-amber-800">
              Check your connection and try again. Previously loaded items may still be available.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => fetchMenu()}
                className="touch-button rounded-xl bg-foreground px-3 py-2 text-sm font-medium text-background"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={`bb-store-layout${searchQuery.trim()?" bb-store-search-active":""}`}>
        <div className="bb-store-hero">
          <ImmersiveHomeHero locationId={activeLocationId} showOverlayControls={false} header={isMobile ? storefrontHeader : null} searchActive={Boolean(searchQuery.trim())} />
        </div>
        <section className="bb-store-categories" aria-labelledby="bb-discovery-heading">
          <h2 id="bb-discovery-heading">What's on your mind?</h2>
          <CategoryTabs categories={categoriesWithItems} active={category} />
          {!activeLocationId && <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground" role="status" data-testid="guest-catalogue-notice">
            {previewLocation ? <>Browsing the {previewLocation.name || previewLocation.title || "food court"} menu. Prices and availability may vary by food court.</> : <>Browse our menu. Select a food court to order.</>}{" "}
            <button type="button" className="font-semibold text-primary underline" onClick={requestOrderingLocation}>Choose food court</button>
          </div>}
        </section>
        {!searchQuery.trim() && featuredItems.length > 0 && <section className="bb-store-featured" aria-labelledby="bb-featured-heading">
          <div className="bb-store-section-heading bb-live-intro" aria-label="Meal-time discovery">
            <div className="bb-live-intro-copy"><h2 id="bb-featured-heading">{period.title}</h2></div>
            <Link to="/" hash="All" className="bb-store-view-all">View All <CaretRightIcon size={14} weight="bold"/></Link>
          </div>
          <div className="customer-menu-rail" role="region" aria-label="Today's menu products" tabIndex={0}>
            {featuredItems.map(item=><div key={item.id} className="customer-menu-slide"><MenuItemCard item={item} onRequestLocation={requestOrderingLocation} compact /></div>)}
          </div>
        </section>}

        <div className="bb-store-snacks">
          {!searchQuery.trim() && snackItems.length > 0 && <section className="bb-store-desktop-snacks" aria-labelledby="bb-snack-menu-heading">
            <div className="bb-store-section-heading"><h2 id="bb-snack-menu-heading">Snacks &amp; More</h2>{activeLocationId && <Link to="/essentials" className="bb-store-view-all">View All <CaretRightIcon size={14}/></Link>}</div>
            <div className="customer-menu-rail" role="region" aria-label="Snack menu products" tabIndex={0}>
              {snackItems.map(item=><div key={item.id} className="customer-menu-slide"><MenuItemCard item={item} onRequestLocation={requestOrderingLocation} compact /></div>)}
            </div>
          </section>}
          <HomeMrpProductsSection locationId={activeLocationId} />
        </div>
        <aside className="bb-store-community"><HallOfHappinessSection /></aside>
        <div className="bb-store-promotions"><HomeCampaignRails locationId={activeLocationId} /></div>
      <main className="bb-store-menu" id="All">
        <div className="bb-menu-stack">
          <h2 className="bb-menu-heading">{searchQuery.trim() ? "Search results" : "Full menu"}</h2>
          <div className="space-y-2 sr-only">
            <h1 className="text-2xl font-bold sm:text-3xl">Menu</h1>
            <p className="text-gray-500 text-sm">
              Browse and order directly from your table
            </p>
            <div className="text-xs font-medium uppercase tracking-wide text-gray-400">
              {filtered.length} item{filtered.length === 1 ? "" : "s"} shown
            </div>
          </div>

          {(loading || (!activeLocationId && locationsLoading)) && (
            <div role="status" aria-label="Loading menu"><div className="bb-live-skeletons" aria-hidden="true">{[0,1,2].map(i=><div key={i} className="bb-live-skeleton"><span/><span/><span/></div>)}</div></div>
          )}

          {!loading && !locationsLoading && filtered.length === 0 && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BowlFoodIcon weight="duotone" />
                </EmptyMedia>
                <EmptyTitle>No Menu Items Available</EmptyTitle>
                <EmptyDescription>
                  Remove filters to see all menu items.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}

          {Object.entries(groups).map(([catName, items]) => (
            <section
              key={catName}
              id={encodeURIComponent(catName)}
              className={`customer-menu-section${items.length === 1 ? " bb-single-category" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2 className="bb-menu-category-heading">
                    {catName}
                  </h2>
                  <span className="bb-menu-count">
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </span>
                </div>
                {activeLocationId && items.length > 1 && items[0]?.category?.id && (
                  <Link
                    to={`/categories/${items[0].category.id}`}
                    className="bb-store-view-all"
                  >
                    See all
                    <CaretRightIcon weight="bold" className="size-3.5" />
                  </Link>
                )}
              </div>

              <div className={`customer-menu-rail${items.length === 1 ? " bb-single-rail" : ""}`} role="region" aria-label={`${catName} products`} tabIndex={0}>
                {items.map((item) => (
                  <div key={item.id} className="customer-menu-slide">
                    <MenuItemCard item={item} onRequestLocation={requestOrderingLocation} compact horizontal={items.length === 1} />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
      </div>
    </div>
  );
}
