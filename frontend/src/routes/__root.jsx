import {
  createRootRoute,
  Outlet,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { CartProvider, useCart } from "../context/CartContext";
import OffCanvasCart from "../components/OffCanvasCart";
import Toast from "../components/Toast";
import StickyCartBar from "../components/StickyCartBar";
import { PreferencesProvider } from "../context/PreferencesContext";
import { TooltipProvider } from "../components/ui/tooltip";
import { AuthProvider } from "../context/AuthContext";
import { Toaster } from "../components/ui/sonner";
import PropTypes from "prop-types";
import SiteFooter from "../components/shared/SiteFooter";
import { HeadContent } from "@tanstack/react-router";
import { useAuth } from "../context/AuthContext";
import { LocationProvider, useLocation as useActiveLocation } from "../context/LocationContext";
import { restoredWorkspaceRedirect } from "@/lib/roles";

function SafeAreaWrapper({ children }) {
  return <div className="flex min-h-screen w-full min-w-0 flex-col">{children}</div>;
}

SafeAreaWrapper.propTypes = {
  children: PropTypes.node,
};

function AuthenticatedRoot() {
  const { authInitialized, user } = useAuth();
  const { activeLocationId } = useActiveLocation();
  const navigate = useNavigate();
  const location = useLocation();
  const targetPath = restoredWorkspaceRedirect(user, authInitialized, location.pathname);
  const isAdminRoute = location.pathname === "/admin" || location.pathname.startsWith("/admin/");
  const isPartnerRoute = location.pathname === "/partner" || location.pathname.startsWith("/partner/");
  const isVendorRoute = location.pathname === "/vendor" || location.pathname.startsWith("/vendor/") || location.pathname === "/operator" || location.pathname.startsWith("/operator/");
  const isOrdersRoute = location.pathname === "/orders";
  const isPreOrderRoute = location.pathname === "/pre-orders";
  const isAuthRoute = ["/login", "/register", "/forget-password", "/operator-onboarding", "/operator-agreement", "/partner-onboarding"].includes(location.pathname);

  useEffect(() => {
    if (targetPath) navigate({ to: targetPath, replace: true });
  }, [targetPath, navigate]);

  const shouldResolveAuthenticatedEntry = Boolean(targetPath);

  if (!authInitialized || shouldResolveAuthenticatedEntry) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <span className="text-sm text-muted-foreground">Loading...</span>
      </div>
    );
  }

  return (
    <PreferencesProvider>
      {!isPartnerRoute && !isVendorRoute && !isPreOrderRoute && <OffCanvasCart />}
      <SafeAreaWrapper>
        <HeadContent />
        <Outlet />
        {!isAdminRoute && !isPartnerRoute && !isVendorRoute && !isOrdersRoute && !isPreOrderRoute && !isAuthRoute && location.pathname !== "/profile" && location.pathname !== "/wallet" && <SiteFooter storefront={(location.pathname === "/" || location.pathname === "/essentials") && Boolean(activeLocationId)} />}
      </SafeAreaWrapper>
      <Toast />
      <Toaster position={(location.pathname === "/" && activeLocationId) || location.pathname === "/admin/kitchen-queue" ? "top-center" : "bottom-right"} />
      {!isPartnerRoute && !isVendorRoute && !isPreOrderRoute && location.pathname !== "/operator-onboarding" && location.pathname !== "/operator-agreement" && location.pathname !== "/partner-onboarding" && location.pathname !== "/" && <StickyCartBar />}
    </PreferencesProvider>
  );
}

function RootComponent() {
  return (
    <TooltipProvider>
      <AuthProvider>
        <LocationProvider>
          <CartProvider>
            <AuthenticatedRoot />
          </CartProvider>
        </LocationProvider>
      </AuthProvider>
    </TooltipProvider>
  );
}

export const Route = createRootRoute({
  component: RootComponent,
});
