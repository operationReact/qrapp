import { useLocation, Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { HouseIcon, ShoppingCartSimpleIcon, UserCircleIcon } from "@phosphor-icons/react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import "@/styles/customer-navigation.css";

export default function MobileMenu({ storefront = false } = {}) {
  const location = useLocation();
  const isMobile = useIsMobile();
  const { user, socialIdentity } = useAuth();
  const { cart, getTotal, openDrawer, closeDrawer } = useCart();
  const totalItems = cart.reduce((sum,item)=>sum+(Number(item.quantity)||0),0);
  const homeActive = location.pathname === "/" || location.pathname === "/essentials" || location.pathname.startsWith("/categories/");
  const cartActive = location.pathname === "/cart";
  const accountActive = ["/profile","/orders","/party-orders","/new-party-order"].includes(location.pathname);
  if (!isMobile) return null;
  const itemClass = "relative grid min-h-11 min-w-0 flex-1 place-items-center rounded-xl py-1 touch-manipulation focus-visible:outline-2 focus-visible:outline-primary";
  const activeClass = "bg-primary/10 text-primary";
  const inactiveClass = "text-muted-foreground";
  return (
    <nav data-testid={storefront ? "storefront-bottom-nav" : "customer-bottom-nav"}
      aria-label="Customer navigation" aria-hidden={false}
      className="bb-customer-nav fixed inset-x-0 bottom-0 z-40 mx-auto flex min-h-[60px] w-full max-w-md items-center gap-1 border-t border-border bg-card px-3 pb-[calc(0.3rem+var(--app-safe-bottom))] pt-1 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
      <Link to="/" hash="" aria-label="Home" aria-current={homeActive?"page":undefined} className={cn(itemClass,homeActive?activeClass:inactiveClass)}>
        <HouseIcon weight={homeActive?"fill":"regular"} className="size-6"/>
        <span className="text-[11px] font-medium">Home</span>
      </Link>
      <button type="button" onClick={()=>cartActive?closeDrawer():openDrawer()}
        aria-label={`Cart, ${totalItems} items, ₹${getTotal().toFixed(2)}`} aria-current={cartActive?"page":undefined}
        className={cn(itemClass,"bb-customer-cart",cartActive?activeClass:inactiveClass)}>
        <span className="bb-customer-cart-icon relative">
          <ShoppingCartSimpleIcon weight={cartActive?"fill":"regular"} className="size-6"/>
          {totalItems>0&&<span key={totalItems} className="bb-live-cart-count absolute -right-2 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">{totalItems}</span>}
        </span>
        <span className="bb-customer-cart-label text-[11px] font-medium">Cart{totalItems>0&&<span className="bb-customer-cart-total"> · ₹{getTotal().toFixed(0)}</span>}</span>
      </button>
      <Link to={user?.token || socialIdentity ? "/profile" : "/login"}
        search={user?.token||socialIdentity?{view:"account"}:undefined}
        aria-label="Account" aria-current={accountActive?"page":undefined}
        className={cn(itemClass,accountActive?activeClass:inactiveClass)}>
        <UserCircleIcon weight={accountActive?"fill":"regular"} className="size-6"/>
        <span className="text-[11px] font-medium">Account</span>
      </Link>
    </nav>
  );
}
