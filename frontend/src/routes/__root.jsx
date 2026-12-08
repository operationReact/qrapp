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
  const { cart } = useCart();
  const { pathname } = useLocation();
  const { activeLocationId } = useActiveLocation();
  const needsCartClearance = cart?.length > 0 && pathname === "/" && !!activeLocationId;
  const style =
    needsCartClearance
      ? { paddingBottom: "calc(86px + env(safe-area-inset-bottom))" }
      : undefined;
  return <div className="flex min-h-screen w-full min-w-0 flex-col" style={style}>{children}</div>;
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
  const isVendorRoute = location.pathname === "/vendor" || location.pathname.startsWith("/vendor/");
  const isOrdersRoute = location.pathname === "/orders";
  const isAuthRoute = ["/login", "/register", "/forget-password"].includes(location.pathname);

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
      {!isPartnerRoute && !isVendorRoute && <OffCanvasCart />}
      <SafeAreaWrapper>
        <HeadContent />
        <Outlet />
        {!isAdminRoute && !isPartnerRoute && !isVendorRoute && !isOrdersRoute && !isAuthRoute && location.pathname !== "/profile" && location.pathname !== "/wallet" && <SiteFooter storefront={(location.pathname === "/" || location.pathname === "/essentials") && Boolean(activeLocationId)} />}
      </SafeAreaWrapper>
      <Toast />
      <Toaster position={location.pathname === "/" && activeLocationId ? "top-center" : "bottom-right"} />
      {!isPartnerRoute && !isVendorRoute && <StickyCartBar />}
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
