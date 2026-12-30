import "@/styles/admin-sidebar-compact.css";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useAdminDashboard } from "@/context/AdminDashboardContext";
import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { SignOutIcon, TerminalWindowIcon, ArrowsClockwiseIcon, SidebarIcon } from "@phosphor-icons/react";
import { ChevronDown, Check, EyeOff, Globe2, MapPin, Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { NAVIGATION_VISIBILITY_KEY, getNavigationVisibility } from "@/services/navigation-visibility-service";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { cn } from "@/lib/utils";
import { canAccessAdmin, hasRole } from "@/lib/roles";
import { ADMIN_NAVIGATION, EMPTY_NAVIGATION_VISIBILITY, applyNavigationVisibility, applyOperatorNavigation, recommendationWorkspacePath, withoutOperatorPages } from "@/lib/adminNavigation";
import { ALL_LOCATIONS } from "@/lib/allLocations";
import { useOperatorView } from "@/hooks/useOperatorView";
import { menuWaitingOptions } from "@/services/menu-review-service";
import { partyBidsWaitingOptions, partyOrdersOptions } from "@/query/options/party-orders";
import { atLocation, needsTeam } from "@/lib/partyOrders";
import { useEffect, useId, useRef, useState } from "react";

function getActiveNavPath(pathname, navPaths) {
  const path = recommendationWorkspacePath(pathname).replace(/\/$/, "") || "/";
  return navPaths.filter(to => path === to || (to !== "/admin" && path.startsWith(to + "/")))
    .sort((a, b) => b.length - a.length)[0];
}

function NavItem({ to, label, icon: Icon = TerminalWindowIcon, active, alertCount, onNavigate, hiddenForOthers }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton tooltip={label} isActive={active} aria-current={active ? "page" : undefined}
        aria-label={label} className="bb-nav-link"
        render={<Link to={to} onClick={onNavigate} activeOptions={{ exact: true }} activeProps={{ "aria-current": active ? "page" : undefined }} inactiveProps={{ "aria-current": active ? "page" : undefined }} data-bb-active={active ? "true" : "false"}>
          <Icon weight={active ? "fill" : "regular"} className="bb-nav-icon" aria-hidden="true" />
          <span className="bb-nav-text">{label}</span>
          {hiddenForOthers && <EyeOff className="bb-nav-hidden-mark" aria-label="Hidden from other admins" />}
          {alertCount > 0 && <span className="bb-nav-badge" aria-label={alertCount + (label === "Party Orders" ? " parties need you" : label === "Menu Price Review" ? " items need you" : " pending orders")}>{alertCount > 9 ? "9+" : alertCount}</span>}
        </Link>} />
    </SidebarMenuItem>
  );
}

export function AdminLocationSelector({ variant = "card" }) {
  const { activeLocation, availableLocations, setActiveLocation, isAllLocations, isLoading, allLocationsOption, canSelectAllLocations } = useActiveLocation();
  const [open, setOpen] = useState(false);
  const popoverRef = useRef(null);
  const triggerRef = useRef(null);
  const listId = useId();
  const locationName = isAllLocations ? "All Locations" : activeLocation?.name || activeLocation?.title || "Select location";
  useEffect(() => {
    if (!open) return;
    const closeOnPointerDown = event => { if (!popoverRef.current?.contains(event.target)) setOpen(false); };
    const closeOnEscape = event => {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    // Close the location list before the surrounding mobile drawer.
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);
  const select = location => {
    setActiveLocation(location);
    setOpen(false);
    triggerRef.current?.focus();
  };
  if (isLoading) return <div className="bb-location-loading" role="status">Loading locations…</div>;
  return (
    <div ref={popoverRef} className={cn("bb-location-control", variant === "flat" && "bb-location-flat")}>
      <button ref={triggerRef} type="button" className="bb-location-trigger" title={locationName}
        onClick={() => setOpen(current => !current)} aria-label={`Select location, currently ${locationName}`} aria-expanded={open} aria-controls={open ? listId : undefined}>
        {isAllLocations ? <Globe2 aria-hidden="true" /> : <MapPin aria-hidden="true" />}
        <span className="bb-location-name">{locationName}</span>
        <ChevronDown className={cn("bb-location-chevron", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <div id={listId} role="group" aria-label="Available locations" className="bb-location-options">
        {canSelectAllLocations && <button type="button" aria-pressed={isAllLocations} onClick={() => select(allLocationsOption || ALL_LOCATIONS)}>
          <Globe2 aria-hidden="true" /><span>All Locations</span>{isAllLocations && <Check aria-hidden="true" />}
        </button>}
        {availableLocations.map(location => {
          const name = location.name || location.title || `Location ${location.id}`;
          const selected = !isAllLocations && String(activeLocation?.id) === String(location.id);
          return <button key={location.id} type="button" aria-pressed={selected} onClick={() => select(location)} title={name}>
            <MapPin aria-hidden="true" /><span>{name}</span>{selected && <Check aria-hidden="true" />}
          </button>;
        })}
        {!availableLocations.length && !canSelectAllLocations && <p className="bb-location-empty">No locations available</p>}
      </div>}
    </div>
  );
}

export function AdminSidebar() {
  const { setUser: setAdmin, user } = useAuth();
  const { activeLocationId, isAllLocations } = useActiveLocation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { setOpenMobile, toggleSidebar, state, isMobile } = useSidebar();
  const { refreshing, loadData, dashboard, dashboardLoading, dashboardRefreshing, dashboardUpdatedAt, dashboardError, error } = useAdminDashboard();
  const alertCount = (dashboard?.delayedOrders ?? 0) + (dashboard?.placedOrders ?? 0);
  const userName = user?.info?.name || user?.name || user?.username || "Admin";
  const isSuperAdmin = Boolean(user?.isSuperUser || hasRole(user, "SUPER_ADMIN", activeLocationId));
  const roleLabel = isSuperAdmin ? "Super Admin" : hasRole(user, "MANAGER", activeLocationId) ? "Manager" : hasRole(user, "KITCHEN_STAFF", activeLocationId) ? "Kitchen Staff" : "Admin";
  const avatar = user?.info?.avatarUrl || user?.avatarUrl || user?.profilePicture;
  const initials = userName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "A";
  const closeMobile = () => setOpenMobile(false);
  const [openSections, setOpenSections] = useState({});
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const roleGroups = ADMIN_NAVIGATION.map(group => ({ ...group, items: group.items.filter(item => hasRole(user, item.roles, activeLocationId)) })).filter(group => group.items.length);
  // Sections and pages hidden on the Menu Visibility page leave everyone's menu except the Super Admin's.
  const visibilityQuery = useQuery({ queryKey: NAVIGATION_VISIBILITY_KEY, queryFn: getNavigationVisibility, enabled: canAccessAdmin(user), staleTime: 60_000 });
  const visibility = visibilityQuery.data || EMPTY_NAVIGATION_VISIBILITY;
  const hiddenSections = new Set(visibility.hiddenSections || []);
  const hiddenPages = new Set(visibility.hiddenPages || []);
  const operatorView = useOperatorView();
  const visibleGroups = isSuperAdmin ? withoutOperatorPages(roleGroups) : applyNavigationVisibility(applyOperatorNavigation(roleGroups, operatorView), visibility);
  // Party bookings waiting for a price, a payment check or a call.
  const partiesOpen = visibleGroups.some(group => group.items.some(item => item.to === "/admin/party-orders"));
  const partiesQuery = useQuery({ ...partyOrdersOptions, enabled: partiesOpen && !operatorView, refetchInterval: 120_000 });
  const myPartiesQuery = useQuery({ ...partyBidsWaitingOptions(activeLocationId), enabled: partiesOpen && operatorView && activeLocationId != null });
  const partyCount = operatorView ? myPartiesQuery.data?.count || 0 : partiesOpen ? atLocation(partiesQuery.data, isAllLocations ? null : activeLocationId).filter(needsTeam).length : 0;
  const menuQuery = useQuery({ ...menuWaitingOptions(isSuperAdmin ? null : activeLocationId), enabled: isSuperAdmin || visibleGroups.some(group => group.items.some(item => item.to === "/admin/menu-reviews")) });
  const countOf = item => item.label === "Kitchen Queue" ? alertCount : item.label === "Party Orders" ? partyCount : item.to === "/admin/menu-reviews" ? menuQuery.data?.count || 0 : 0;
  const sectionCount = items => items.reduce((sum, item) => sum + countOf(item), 0);
  const activeNavPath = getActiveNavPath(pathname, visibleGroups.flatMap(group => group.items.map(item => item.to)));
  const collapsed = !isMobile && state === "collapsed";
  const updating = refreshing || dashboardLoading || dashboardRefreshing;
  const syncFailed = Boolean(error || dashboardError);
  const syncLabel = updating ? "Updating…" : syncFailed ? "Sync unavailable" : dashboardUpdatedAt ? "Connected" : "Sync idle";
  const syncState = updating ? "busy" : syncFailed ? "error" : dashboardUpdatedAt ? "ready" : "idle";
  useEffect(() => {
    const section = ADMIN_NAVIGATION.find(group => group.items.some(item => item.to === activeNavPath))?.section;
    setOpenSections(section ? { [section]: true } : {});
    setQuery("");
  }, [activeNavPath]);

  const displayedGroups = searching && !collapsed ? visibleGroups.map(group => ({ ...group, items: group.items.filter(item => `${item.label} ${group.section}`.toLowerCase().includes(query.trim().toLowerCase())) })).filter(group => group.items.length) : visibleGroups;
  const renderItem = (item, section) => <NavItem key={item.to} {...item} active={item.to === activeNavPath} alertCount={countOf(item)} onNavigate={closeMobile}
    hiddenForOthers={isSuperAdmin && (hiddenPages.has(item.to) || hiddenSections.has(section))} />;

  return (
    <Sidebar collapsible="icon" mobileWidth="min(320px, calc(100vw - 24px))" className="bb-compact-admin-sidebar">
      <SidebarHeader className="bb-admin-header">
        <div className="bb-admin-brand">
          <Link to="/admin" className="bb-admin-brand-link" onClick={closeMobile} aria-label="Bro & Bro Admin Console">
            <img src="/bro-logo.png" alt="" /><span>{roleLabel === "Super Admin" ? "Super Admin" : "Admin Console"}</span>
          </Link>
          <button type="button" className="bb-admin-icon-button bb-admin-mobile-close" onClick={closeMobile} aria-label="Close admin menu"><X aria-hidden="true" /></button>
          <button type="button" className="bb-admin-icon-button bb-admin-desktop-toggle" onClick={toggleSidebar} aria-label="Collapse or expand navigation" title="Collapse or expand navigation"><SidebarIcon aria-hidden="true" /></button>
        </div>
        <div className="bb-admin-profile">
          <div className="bb-admin-avatar">{avatar ? <img src={avatar} alt="" /> : <span aria-hidden="true">{initials}</span>}</div>
          <div className="bb-admin-identity"><p title={userName}>{userName}</p><span>{roleLabel}</span></div>
        </div>
        <div className="bb-admin-mobile-location">{canAccessAdmin(user) && <AdminLocationSelector />}</div>
      </SidebarHeader>

      <nav aria-label="Admin navigation" className="bb-admin-nav">
        {!collapsed && <div className="bb-nav-search"><Search aria-hidden="true" /><input aria-label="Search admin menu" placeholder="Search menu" value={query} onChange={event => setQuery(event.target.value)} />{query && <button type="button" aria-label="Clear menu search" onClick={() => setQuery("")}><X aria-hidden="true" /></button>}</div>}
        <SidebarContent className="bb-admin-nav-scroll">
          {searching && !collapsed && displayedGroups.length === 0 && <p className="bb-nav-empty">No matching menu items</p>}
          {displayedGroups.map(({ section, items, icon: SectionIcon }) => {
            const containsActive = items.some(item => item.to === activeNavPath);
            const isOpen = collapsed || searching || (openSections[section] ?? containsActive);
            const label = section;
            const grouped = section !== "Dashboard";
            const showHeading = grouped && !collapsed;
            const sectionId = "bb-nav-" + section.toLowerCase().replace(/[^a-z0-9]+/g, "-");
            return <div key={section} className={cn("bb-nav-group", grouped && "bb-nav-group-nested", containsActive && "bb-nav-group-active", collapsed && "bb-nav-group-rail")}>
              {showHeading && (searching ? <div className="bb-nav-section bb-nav-section-search">
                <span className="bb-section-tile">{SectionIcon && <SectionIcon weight="duotone" aria-hidden="true" />}</span><span className="bb-section-label">{label}</span>
              </div> : <button type="button" className="bb-nav-section" aria-expanded={isOpen} aria-controls={sectionId}
                onClick={() => setOpenSections(current => ({ ...current, [section]: !isOpen }))}>
                <span className="bb-section-tile">{SectionIcon && <SectionIcon weight="duotone" aria-hidden="true" />}</span>
                <span className="bb-section-label">{label}</span>
                {isSuperAdmin && hiddenSections.has(section) && <EyeOff className="bb-nav-hidden-mark" aria-label="Section hidden from other admins" />}
                {sectionCount(items) > 0 && <span className="bb-nav-badge" aria-label={sectionCount(items) + " waiting"}>{sectionCount(items) > 9 ? "9+" : sectionCount(items)}</span>}
                <ChevronDown className={cn("bb-section-chevron", isOpen && "rotate-180")} aria-hidden="true" />
              </button>)}
              <SidebarMenu id={sectionId} hidden={grouped && !isOpen} className={cn("bb-nav-list", showHeading && "bb-nav-children")}>
                {(!grouped || isOpen) && items.map(item => renderItem(item, section))}
              </SidebarMenu>
            </div>;
          })}
        </SidebarContent>
      </nav>

      <SidebarFooter className="bb-admin-footer">
        <div className="bb-admin-sync">
          <span className="bb-sync-label" role="status"><span className="bb-sync-dot" data-state={syncState} />{syncLabel}</span>
          <button type="button" className="bb-admin-icon-button" onClick={() => loadData({ quiet: true })} disabled={updating} aria-label="Refresh data" title={syncLabel}>
            <ArrowsClockwiseIcon className={cn(updating && "motion-safe:animate-spin")} aria-hidden="true" />
          </button>
        </div>
        <SidebarMenu className="bb-nav-list">
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign Out" className="bb-nav-link" aria-label="Sign Out" render={<button type="button" onClick={() => { setAdmin(null); navigate({ to: "/login" }); closeMobile(); }}>
              <SignOutIcon className="bb-nav-icon" aria-hidden="true" /><span className="bb-nav-text">Sign Out</span>
            </button>} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
