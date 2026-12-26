import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, useRef, useLayoutEffect } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { WalletIcon } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import { walletBalanceOptions } from "@/query/options/wallet";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  useCarousel,
} from "@/components/ui/carousel";
import { LocationSelector } from "@/components/LocationSelector";
import SearchBar from "@/components/shared/SearchBar";
import SegmentedFilter from "@/components/SegmentedFilter";
import { homeCampaignFeedOptions } from "@/query/options/home-campaigns";
import CampaignPresentation from "./CampaignPresentationView";
import { selectLaunchCampaigns } from "./campaignScenes";
import { createHeroClock, heroCardTime } from "./heroTiming";
import { preOrderItemsOptions } from "@/query/options/orders";
import { PREORDER_LAUNCHED, eligiblePreOrderItems } from "@/lib/preOrderFlow";
import {publicCombosOptions} from "@/query/options/combos";
import { hallOfHappinessConfigOptions } from "@/query/options/hall-of-happiness";
import { hasPhotoSharing } from "@/lib/loginOptions";
import CombosDrawer from "@/components/CombosDrawer";
import BuildYourOwnComboDrawer from "@/components/BuildYourOwnComboDrawer";

// Fallback billboard shown only when no HERO campaign is configured (never a
// fake campaign — just a tasteful brand backdrop so search/location/filters
// stay usable).
const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1601050690597-df0568f70950?q=80&w=1200&auto=format&fit=crop";

const reducedMotionQuery="(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(listener){
 const media=window.matchMedia(reducedMotionQuery);
 media.addEventListener("change",listener);
 return ()=>media.removeEventListener("change",listener);
}
function readReducedMotion(){return window.matchMedia(reducedMotionQuery).matches;}

/** Keeps the cards moving. They wait while touched, hovered, used by keyboard, off screen or behind a pop-up. */
function useHeroRotation(api, campaigns, running, busy) {
  const clock = useRef(null), cards = useRef(campaigns);
  useEffect(() => { cards.current = campaigns; });
  const times = campaigns.map(heroCardTime).join();
  useEffect(() => {
    if (!api || !running || cards.current.length <= 1) return undefined;
    const hero = createHeroClock(() => api.scrollNext());
    clock.current = hero;
    const root = api.rootNode(), listening = new AbortController(), { signal } = listening;
    const begin = () => hero.start(heroCardTime(cards.current[api.selectedScrollSnap()]));
    const touch = () => hero.hold("touch"), letGo = () => hero.release("touch");
    const seen = () => (document.hidden ? hero.hold("hidden") : hero.release("hidden", true));
    api.on("select", begin).on("reInit", begin).on("pointerDown", touch).on("pointerUp", letGo);
    document.addEventListener("visibilitychange", seen, { signal });
    // Phones also send mouse events after a tap and never take them back, so only a real mouse counts.
    root.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hero.hold("mouse"); }, { signal });
    root.addEventListener("pointerleave", () => hero.release("mouse"), { signal });
    root.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) hero.hold("keyboard"); }, { signal });
    root.addEventListener("focusout", () => hero.release("keyboard"), { signal });
    // A card's show begins once its pictures have loaded; count its time from there.
    root.addEventListener("hero-show-start", (e) => { if (e.target.dataset.campaignActive === "true") begin(); }, { signal });
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => (entries.at(-1).isIntersecting ? hero.release("away", true) : hero.hold("away")));
    observer?.observe(root);
    begin();
    if (document.hidden) hero.hold("hidden");
    return () => {
      hero.stop(); clock.current = null; listening.abort(); observer?.disconnect();
      api.off("select", begin).off("reInit", begin).off("pointerDown", touch).off("pointerUp", letGo);
    };
  }, [api, running, times]);
  useEffect(() => { if (busy) clock.current?.hold("busy"); else clock.current?.release("busy"); }, [busy, api, running, times]);
}

function HeroDots({ campaigns, busy }) {
  const { api } = useCarousel();
  const count = campaigns.length;
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!api) return;
    const sync = () => setSelected(api.selectedScrollSnap());
    sync();
    api.on("select", sync);
    api.on("reInit", sync);
    return () => {
      api.off("select", sync);
      api.off("reInit", sync);
    };
  }, [api]);

  const reducedMotion = useSyncExternalStore(subscribeReducedMotion,readReducedMotion,()=>true);
  useHeroRotation(api, campaigns, !paused && !reducedMotion, busy);

  if (count <= 1) return null;

  return (
    <div
      role="group"
      aria-label="Hero campaigns"
      className="hero-campaign-navigation absolute inset-x-0 bottom-1 z-20 flex items-center justify-center gap-1.5"
    >
      {Array.from({ length: count }).map((_, i) => (
        <button
          type="button"
          key={i}
          aria-label={`Show campaign ${i + 1}`}
          aria-current={selected === i ? "true" : undefined}
          className="hero-campaign-dot"
          onClick={() => api?.scrollTo(i, reducedMotion)}
        ><span /></button>
      ))}
      {!reducedMotion && <button type="button" className="hero-campaign-pause bb-motion-control bb-hero-focus-control" aria-label={paused ? "Play campaigns" : "Pause campaigns"} title={paused ? "Resume slideshow" : "Pause slideshow"} onClick={() => setPaused(!paused)}><svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{paused ? <path d="M5 3l8 5-8 5z"/> : <><rect x="4" y="3" width="2.5" height="10" rx="1"/><rect x="9.5" y="3" width="2.5" height="10" rx="1"/></>}</svg></button>}
    </div>
  );
}

function HeroSlide({ campaign, handlers, index }) {
  const { api } = useCarousel();
  const subscribe = useCallback((onStoreChange) => {
    if (!api) return () => {};
    api.on("select", onStoreChange);
    api.on("reInit", onStoreChange);
    return () => {
      api.off("select", onStoreChange);
      api.off("reInit", onStoreChange);
    };
  }, [api]);
  const getSnapshot = useCallback(
    () => (api ? api.selectedScrollSnap() === index : index === 0),
    [api, index],
  );
  const active = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return (
    <CampaignPresentation
      campaign={{ ...campaign, isActive: active }}
      handlers={handlers}
      fallbackImage={FALLBACK_IMAGE}
      eager
    />
  );
}

/**
 * ImmersiveHomeHero — one continuous visual canvas. Location, logo, search,
 * Veg/Non-Veg and the data-driven HERO campaign carousel are all layered on
 * top of a single full-bleed background; there are no stacked white card
 * sections.
 */
export default function ImmersiveHomeHero({
  locationId,
  onSearch,
  vegFilter,
  onVegFilterChange,
  showOverlayControls = true,
  header = null,
  searchActive = false,
}) {
  const navigate = useNavigate();
  const { data } = useQuery(homeCampaignFeedOptions(locationId));
  const { user } = useAuth();
  const { data: walletData, isLoading: loadingWallet } = useQuery({
    ...walletBalanceOptions,
    enabled: !!user?.token,
  });
  const walletBalance = walletData?.balance ?? null;
  const { data: preOrderItems } = useQuery({...preOrderItemsOptions(locationId),enabled:PREORDER_LAUNCHED&&!!locationId});
  const {data:fixedCombos}=useQuery(publicCombosOptions(locationId));
  const wallConfig=useQuery({...hallOfHappinessConfigOptions(locationId),enabled:locationId!=null&&hasPhotoSharing()});
  const wallShown=wallConfig.data?.enabled===true;
  const heroCampaigns=useMemo(()=>{
    const prices=(Array.isArray(fixedCombos)?fixedCombos:[]).filter(c=>c.availabilityStatus==="AVAILABLE"&&Number(c.sellableMenuItemId)>0&&Number(c.comboPrice)>0).map(c=>Number(c.comboPrice));
    const min=prices.length?Math.min(...prices):null;
    return selectLaunchCampaigns(data?.hero,PREORDER_LAUNCHED&&eligiblePreOrderItems(preOrderItems,locationId).length>0,wallShown).map(c=>c.targetType==="CAMPAIGN"&&c.targetId==="preorder"?{...c,subtitle:PREORDER_LAUNCHED?"Plan ahead. Pick up fresh.":"Advance ordering is coming soon.",ctaLabel:"Pre-order"}:c.targetType==="COMBO"&&min!=null?{...c,subtitle:"Full meals from "+min.toLocaleString("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2})}:c);
  },[data?.hero,preOrderItems,fixedCombos,locationId,wallShown]);
  const slides = heroCampaigns.length > 0 ? heroCampaigns : [{ id: "fallback", title: "Good food. Great breaks.", subtitle: "Explore your food court menu.", badge: "BRO & BRO", animationPreset: "NONE" }];

  const canvasRef = useRef(null);
  const headerRef = useRef(null);
  useLayoutEffect(() => {
    if (!header || !headerRef.current || !canvasRef.current) return;
    const node = headerRef.current;
    const canvas = canvasRef.current;
    const sync = () => canvas.style.setProperty("--bb-hero-controls-height", `${node.getBoundingClientRect().height}px`);
    sync();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(node);
    window.addEventListener("resize",sync);
    return () => { observer?.disconnect(); window.removeEventListener("resize",sync); };
  }, [Boolean(header)]);

  const [combosOpen, setCombosOpen] = useState(false);
  const [byocOpen, setByocOpen] = useState(false);

  const handlers = {
    openPreOrder: () => navigate({to:"/pre-orders"}),
    openPartyOrder: () => navigate({to:"/new-party-order"}),
    openWall: () => navigate({to:"/wall-of-happiness"}),
    openCombos: () => setCombosOpen(true),
    openByoc: () => setByocOpen(true),
  };

  return (
    <div ref={canvasRef} className={`customer-home-hero relative isolate overflow-hidden rounded-b-3xl${header ? " bb-unified-canvas" : ""}${header && searchActive ? " bb-canvas-searching" : ""}`} data-unified-canvas={header ? "true" : undefined}>
      {header && <div ref={headerRef} className="bb-hero-controls">{header}</div>}
      {header && <div className="bb-hero-promotion-space" aria-hidden="true"/>}
      <CombosDrawer open={combosOpen} onOpenChange={setCombosOpen} />
      <BuildYourOwnComboDrawer open={byocOpen} onOpenChange={setByocOpen} />

      <Carousel
        opts={{ loop: heroCampaigns.length > 1 }}
        className="bb-hero-carousel absolute inset-0 h-full"
      >
        <CarouselContent className="ml-0 h-full">
          {slides.map((campaign, index) => (
            <CarouselItem key={campaign.id} className="h-full pl-0">
              <HeroSlide campaign={campaign} handlers={handlers} index={index} />
            </CarouselItem>
          ))}
        </CarouselContent>
        <HeroDots campaigns={slides} busy={combosOpen || byocOpen} />
      </Carousel>

      {showOverlayControls && (
        <>
          {/* Desktop: Unified premium control system in one row */}
          <div className="hidden lg:block lg:absolute lg:inset-x-0 lg:top-1/2 lg:-translate-y-1/2 lg:z-20">
            {/* Search + Filters: Desktop only, aligned in same row */}
            <div className="flex items-center gap-3 max-w-5xl w-full px-3 mx-auto lg:max-w-5xl">
              <div className="min-w-0 flex-1 lg:max-w-2xl">
                <SearchBar home onSearch={onSearch} />
              </div>
              <SegmentedFilter compact value={vegFilter} onChange={onVegFilterChange} />
            </div>
          </div>

          {/* Mobile only: Location, Search + Filters */}
          <div className="lg:hidden absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <LocationSelector overlay className="min-w-0 flex-1" />
            {user ? (
              <Link
                to="/wallet"
                aria-label="Open wallet"
                className="touch-manipulation relative flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-white/25 bg-black/25 px-3 text-white backdrop-blur-sm"
              >
                <WalletIcon weight="fill" className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span className="flex flex-col items-start leading-tight">
                  <span className="block text-[9px] font-semibold uppercase tracking-[0.06em] text-white/70">Wallet</span>
                  <span className="block text-[13px] font-bold tabular-nums drop-shadow-sm">
                    {loadingWallet
                      ? "..."
                      : walletBalance == null
                        ? "—"
                        : `₹${walletBalance.toFixed(0)}`}
                  </span>
                </span>
              </Link>
            ) : (
              <Link to="/" className="shrink-0 rounded-xl bg-white/95 p-1.5 shadow-md" aria-label="BRO & BRO">
                <img src="/bro-logo.png" alt="BRO & BRO" className="h-7 w-7 object-contain" />
              </Link>
            )}
          </div>

          {/* Mobile only: Search + Filters below header */}
          <div className="lg:hidden absolute inset-x-0 top-[60px] z-20 flex items-center gap-2 px-3">
            <div className="min-w-0 flex-1">
              <SearchBar home onSearch={onSearch} />
            </div>
            <SegmentedFilter compact value={vegFilter} onChange={onVegFilterChange} />
          </div>
        </>
      )}
    </div>
  );
}

ImmersiveHomeHero.propTypes = {
  locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  onSearch: PropTypes.func,
  vegFilter: PropTypes.string,
  onVegFilterChange: PropTypes.func,
  showOverlayControls: PropTypes.bool,
  header: PropTypes.node,
  searchActive: PropTypes.bool,
};
