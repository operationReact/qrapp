import { useEffect, useState } from "react";
import { Check, ChevronDown, Globe, MapPin, RefreshCw } from "lucide-react";
import { useLocation } from "@/context/LocationContext";
import { isAllLocationsSelection } from "@/lib/allLocations";
import { assignableSectionLocations } from "@/lib/sectionLocation";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTrigger,
  DrawerTitle,
} from "@/components/ui/drawer";

const operatorNameOf = (location) => (typeof location?.operatorName === "string" ? location.operatorName.trim() : "");

/**
 * dashboard: admin dashboard look ("Food court" instead of "Ordering from", no "Browse all").
 * sectionScoped: regular admins pick among their assigned food courts as a page-level override
 * (never the global ordering location); with a single food court it shows as a plain label.
 */
export function LocationSelector({ className = "", home = false, header = false, overlay = false, allowAllLocations = false, dashboard = false, sectionScoped = false }) {
  const {
    activeLocation,
    availableLocations,
    setActiveLocation,
    clearActiveLocation,
    isLoading,
    error,
    refetch,
    isAllLocations,
    canSelectAllLocations,
    allLocationsOption,
    setSectionLocation,
    clearSectionLocation,
  } = useLocation();
  // Section overrides are transient and must not leak into another page.
  useEffect(() => () => { if (sectionScoped) clearSectionLocation?.(); }, [sectionScoped, clearSectionLocation]);
  const [open, setOpen] = useState(false);
  const showAllLocations = allowAllLocations && canSelectAllLocations && !sectionScoped;
  const label = dashboard ? "Food court" : header || overlay ? "Ordering From" : "Ordering from";
  const choices = sectionScoped ? assignableSectionLocations(availableLocations) : availableLocations;
  const choose = location => sectionScoped ? setSectionLocation(location) : setActiveLocation(location);

  if (error) {
    return (
      <Button
        variant={overlay ? "ghost" : header ? "ghost" : "outline"}
        size="lg"
        className={`touch-manipulation ${overlay ? "min-h-10 rounded-xl border border-white/25 bg-black/25 px-3 text-[12px] text-white backdrop-blur-sm hover:bg-black/35 hover:text-white" : header ? "min-h-10 rounded-xl border border-border/70 bg-card px-3 text-[12px]" : "min-h-11"} ${className}`}
        onClick={() => refetch()}
      >
        <RefreshCw className="size-4" /> Retry
      </Button>
    );
  }

  if (isLoading) {
    return (
      <div
        className={`${header ? "h-10 w-[168px] rounded-xl" : "h-11 w-44 rounded-xl"} animate-pulse ${overlay ? "bg-white/15" : "bg-zinc-100"} ${className}`}
        aria-label="Loading locations"
      />
    );
  }

  if (!choices.length) {
    return (
      <button
        type="button"
        onClick={() => refetch()}
        className={`touch-manipulation relative flex min-h-10 min-w-0 items-center gap-2 rounded-xl border px-3 text-[12px] font-bold ${overlay ? "border-white/25 bg-black/25 text-white backdrop-blur-sm" : "border-border/70 bg-card text-foreground"} ${className}`}
      >
        <MapPin className={`size-4 shrink-0 ${overlay ? "text-white" : "text-primary"}`} aria-hidden="true" />
        <span className="truncate">Location</span>
      </button>
    );
  }

  const locationName = activeLocation?.name || activeLocation?.title || "Location";
  // The vendor credited for this food court ("Operated by ..."). Read from the fresh location list,
  // since the remembered active location may predate the field. Customer views only.
  const operatorName = dashboard || isAllLocationsSelection(activeLocation) ? "" : operatorNameOf(
    availableLocations.find((l) => String(l.id) === String(activeLocation?.id)) || activeLocation);

  const triggerClass = overlay
    ? `touch-manipulation relative flex min-w-0 items-center gap-2 rounded-xl border border-white/25 bg-black/30 px-3 py-1.5 text-left backdrop-blur-sm ${className}`
    : `touch-manipulation relative flex min-w-0 items-center gap-2 border border-border/80 bg-card px-3 text-left ${header ? "min-h-11 w-full rounded-xl shadow-sm" : home ? "min-h-12 rounded-2xl shadow-[0_2px_10px_rgba(42,35,30,0.04)]" : "min-h-11 rounded-xl"} ${className}`;

  const triggerContent = (chevron) => <>
    {isAllLocations
      ? <Globe className={`size-[17px] shrink-0 ${overlay ? "text-white" : "text-primary"}`} aria-hidden="true" />
      : <MapPin className={`size-[17px] shrink-0 ${overlay ? "text-white" : "text-primary"}`} aria-hidden="true" />}
    <span className="min-w-0 flex-1 leading-tight">
      <span className={`bb-location-label block font-semibold uppercase tracking-[0.06em] ${overlay ? "text-white/70" : "text-muted-foreground"} ${header || overlay ? "text-[9px]" : "text-[10px]"}`}>
        {label}
      </span>
      <span className={`bb-location-name block truncate font-bold text-[13px] ${overlay ? "text-white drop-shadow-sm" : "text-foreground"}`}>
        {locationName}
      </span>
      {operatorName && <span className={`bb-location-operator block truncate text-[10px] font-medium ${overlay ? "text-white/80" : "text-muted-foreground"}`}>
        Operated by <span className="font-semibold" style={{ color: "inherit" }}>{operatorName}</span>
      </span>}
    </span>
    {chevron && <ChevronDown className={`size-3.5 shrink-0 ${overlay ? "text-white/80" : "text-primary"}`} aria-hidden="true" />}
  </>;

  // One assigned food court: nothing to choose, so show it as a label in the same card.
  if (sectionScoped && choices.length < 2) {
    return <div className={triggerClass} role="group" aria-label={`${label}: ${locationName}`}>{triggerContent(false)}</div>;
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <button
          type="button"
          className={triggerClass}
          aria-label="Open location selector"
          aria-expanded={open}
        >
          {triggerContent(true)}
        </button>
      </DrawerTrigger>
      <DrawerContent className="mx-auto w-full max-w-md max-h-[min(80vh,80dvh)] overscroll-contain rounded-t-2xl pb-[env(safe-area-inset-bottom)] [touch-action:pan-y]">
        <DrawerHeader>
          <DrawerTitle>Select location</DrawerTitle>
          <DrawerDescription>{dashboard ? "Choose which food court's numbers to show." : "Choose where you want to browse the menu."}</DrawerDescription>
        </DrawerHeader>
        <div className="px-4 pb-4">
          {activeLocation && !isAllLocations && !dashboard && !sectionScoped && (
            <button
              type="button"
              className="mb-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-[#e5e2dd] bg-[#fcfbfa] px-3 text-sm font-semibold text-[#514d48] transition hover:bg-[#f8f7f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              onClick={() => {
                clearActiveLocation();
                setOpen(false);
              }}
            >
              Browse all locations
            </button>
          )}
          <div className="grid gap-2">
            {showAllLocations && (
              <button
                key="all-locations"
                type="button"
                className={`touch-manipulation flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left text-sm ${isAllLocations ? "border-primary bg-primary/5 text-primary" : "border-border bg-card text-foreground"}`}
                onClick={() => {
                  setActiveLocation(allLocationsOption);
                  setOpen(false);
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Globe className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate pr-2 font-medium">All Locations</span>
                </span>
                {isAllLocations && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            )}
            {choices.map((location) => {
              const name = location.name || location.title || `Location ${location.id}`;
              const isActive = !isAllLocations && !isAllLocationsSelection(location)
                && String(activeLocation?.id) === String(location.id);
              return (
                <button
                  key={location.id}
                  type="button"
                  className={`touch-manipulation flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left text-sm ${isActive ? "border-primary bg-primary/5 text-primary" : "border-border bg-card text-foreground"}`}
                  onClick={() => {
                    choose(location);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0 pr-2">
                    <span className="block truncate font-medium">{name}</span>
                    {!dashboard && operatorNameOf(location) && <span className="block truncate text-xs text-muted-foreground">Operated by {operatorNameOf(location)}</span>}
                  </span>
                  {isActive && <Check className="size-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
