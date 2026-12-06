import { useLocation, Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useScrollVisibility } from "@/hooks/useScrollVisibility";
import {
  CompassIcon,
  HouseIcon,
  CubeIcon,
  ShoppingCartSimpleIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";

const items = [
  {
    key: "home",
    label: "Home",
    icon: ({ className }) => (
      <picture className={`${className} overflow-hidden`}>
        <img
          src="/bro-logo.png"
          alt="Bro Logo"
          className="size-full object-contain [body[data-segmented-filter='veg']_&]:hidden animate-in"
        />
        <img
          src="/brand/veg.png"
          alt="Bro Logo Veg"
          className="size-full object-contain [body:where([data-segmented-filter='all'],[data-segmented-filter='nonveg'])_&]:hidden animate-in"
        />
      </picture>
    ),
    path: "/",
  },
  {
    key: "search",
    label: "Explore",
    icon: CompassIcon,
    path: "/search",
  },
  {
    key: "cart",
    label: "Cart",
    icon: ShoppingCartSimpleIcon,
    path: "/cart",
  },
  {
    key: "account",
    label: "Account",
    icon: UserCircleIcon,
    path: "/profile",
  },
];

export default function MobileMenu({ storefront = false } = {}) {
  const location = useLocation();
  const isMobile = useIsMobile();
  const { user, socialIdentity } = useAuth();
  const { cart, getTotal, openDrawer, closeDrawer } = useCart();
  const scrollVisible = useScrollVisibility();
  const visible = storefront || scrollVisible;
  const totalItems = cart.reduce((sum,item)=>sum+(Number(item.quantity)||0),0);

  const shouldOpenCartDrawer = location.pathname !== "/cart";

  if (!isMobile) return null;

  const navItemClass =
    "touch-manipulation relative grid min-h-11 min-w-11 flex-1 place-items-center transition-transform focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary after:absolute after:top-0 after:h-0.5 after:w-12 after:scale-y-0 after:rounded-b-xl after:bg-primary";

  return (
    <nav
      data-testid={storefront ? "storefront-bottom-nav" : undefined}
      aria-hidden={!visible}
      inert={!visible}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 mx-auto flex min-h-[60px] w-full max-w-md isolate items-end justify-between border-x border-t border-border bg-card px-2 pb-[calc(0.3rem+var(--app-safe-bottom))] pt-1 shadow-[0_8px_28px_rgba(0,0,0,0.05)] transition-transform duration-300 ease-out will-change-transform md:min-h-0 md:py-3",
        visible ? "translate-y-0" : "translate-y-full",
        storefront && "bb-store-bottom-nav",
      )}
    >
      {(storefront ? [{...items[0], icon:HouseIcon}, items[1], {key:"orders",label:"Orders",icon:CubeIcon,path:"/orders"}] : items.slice(0, -2)).map((item) => {
        const isActive = location.pathname === item.path;
        return (
          <Link
            key={item.key}
            to={item.key==="orders" && !user?.token && !socialIdentity ? "/login" : item.path}
            className={cn(navItemClass, isActive && "after:scale-y-100")}
            aria-label={item.label}
            aria-current={isActive ? "page" : undefined}
          >
            <item.icon
              weight={isActive ? "fill" : undefined}
              className={`size-5 mb-0.5 transition-all md:size-6 ${isActive ? "text-primary scale-105 md:scale-110" : "text-zinc-400"}`}
            />
            <span
              className={`h-full overflow-y-clip text-[10px] font-medium ${isActive ? "text-primary" : "text-zinc-400"}`}
            >
              {item.label}
            </span>
          </Link>
        );
      })}

      <button
        type="button"
        onClick={() => {
          if (shouldOpenCartDrawer) {
            openDrawer();
          } else {
            closeDrawer();
          }
        }}
        className={cn(navItemClass, storefront && "bb-store-nav-cart", location.pathname === "/cart" && "after:scale-y-100")}
        aria-label={storefront ? `Cart, ${totalItems} items, ₹${getTotal().toFixed(2)}` : "Cart"}
        aria-current={location.pathname === "/cart" ? "page" : undefined}
      >
        <span className="relative">
          <ShoppingCartSimpleIcon
            weight={location.pathname === "/cart" ? "fill" : undefined}
            className={`size-5 mb-0.5 transition-all md:size-6 ${location.pathname === "/cart" ? "text-primary scale-105 md:scale-110" : "text-zinc-400"}`}
          />
          {cart.length > 0 && (
            <span key={storefront ? totalItems : cart.length} className={cn("absolute will-change-transform origin-center -right-1 -top-1 align-middle h-4 min-w-[1rem] animate-in-scaled rounded-full grid place-items-center text-center text-[11px] font-semibold bg-primary text-secondary",storefront && "bb-live-cart-count")}>
              {storefront ? cart.reduce((sum,item)=>sum+(Number(item.quantity)||0),0) : cart.length}
            </span>
          )}
        </span>
        <span
          className={`h-full overflow-y-clip text-[10px] font-medium ${location.pathname === "/cart" ? "text-primary" : "text-zinc-400"}`}
        >
          {storefront && totalItems > 0 ? `₹${getTotal().toFixed(2)}` : "Cart"}
        </span>
      </button>

      <Link
        to={user?.token || socialIdentity ? "/profile" : "/login"}
        search={user?.token || socialIdentity ? {view:"account"} : undefined}
        className={cn(navItemClass, location.pathname === "/profile" && "after:scale-y-100")}
        aria-label="Account"
        aria-current={location.pathname === "/profile" ? "page" : undefined}
      >
        <UserCircleIcon weight="fill" className={`size-5 mb-0.5 transition-all md:size-6 ${location.pathname === "/profile" ? "text-primary scale-105" : "text-zinc-400"}`}/>
        <span className={`text-[10px] font-medium ${location.pathname === "/profile" ? "text-primary" : "text-zinc-400"}`}>Account</span>
      </Link>
    </nav>
  );
}
