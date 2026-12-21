import { useEffect, useRef, useState } from "react";
import { useLocation, Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { HouseIcon, ShoppingCartSimpleIcon, UserCircleIcon, SignInIcon } from "@phosphor-icons/react";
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
  const signedIn = Boolean(user?.token || socialIdentity);
  const accountLabel = signedIn ? "Account" : "Login";
  const accountActive = signedIn && ["/profile","/orders","/party-orders","/new-party-order"].includes(location.pathname);
  const navRef = useRef(null);
  const previousCartCount = useRef(totalItems);
  const cartRevealUntil = useRef(0);
  const [scrollHidden, setScrollHidden] = useState(false);
  const autoHide = isMobile && storefront && location.pathname === "/";

  // Reveal on route changes and cart updates, even when the user is mid-scroll.
  useEffect(() => {
    if (previousCartCount.current !== totalItems) {
      previousCartCount.current = totalItems;
      cartRevealUntil.current = performance.now() + 900;
    }
    setScrollHidden(false);
  }, [location.pathname, totalItems, autoHide]);

  useEffect(() => {
    if (!autoHide) return;
    let previous = Math.max(0, window.scrollY);
    let distance = 0;
    let frame = 0;
    const reveal = () => {
      distance = 0;
      setScrollHidden(false);
    };
    const update = () => {
      frame = 0;
      const root = document.scrollingElement || document.documentElement;
      const current = Math.max(0, window.scrollY);
      const delta = current - previous;
      previous = current;
      const nearEnd = current + window.innerHeight >= root.scrollHeight - 8;
      if (current <= 24 || nearEnd || performance.now() < cartRevealUntil.current || navRef.current?.querySelector(":focus-visible")) {
        reveal();
        return;
      }
      if (Math.abs(delta) < 1) return;
      if (Math.sign(distance) !== Math.sign(delta)) distance = 0;
      distance += delta;
      if (distance >= 28) {
        setScrollHidden(true);
        distance = 0;
      } else if (distance <= -18) {
        reveal();
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const onKeyDown = (event) => {
      if (event.key === "Tab") reveal();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", reveal);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", reveal);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [autoHide]);

  const hidden = autoHide && scrollHidden;
  if (!isMobile || location.pathname !== "/") return null;
  const itemClass = "relative grid min-h-11 min-w-0 flex-1 place-items-center rounded-xl py-1 touch-manipulation focus-visible:outline-2 focus-visible:outline-primary";
  const activeClass = "text-primary";
  const inactiveClass = "text-muted-foreground";
  return (
    <nav data-testid={storefront ? "storefront-bottom-nav" : "customer-bottom-nav"}
      ref={navRef} aria-label="Customer navigation" aria-hidden={hidden}
      inert={hidden} data-scroll-hidden={hidden ? "true" : "false"}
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
      <Link to={signedIn ? "/profile" : "/login"}
        search={signedIn?{view:"account"}:undefined}
        aria-label={accountLabel} aria-current={accountActive?"page":undefined}
        className={cn(itemClass,accountActive?activeClass:inactiveClass)}>
        {signedIn ? <UserCircleIcon weight={accountActive?"fill":"regular"} className="size-6"/> : <SignInIcon className="size-6"/>}
        <span className="text-[11px] font-medium">{accountLabel}</span>
      </Link>
    </nav>
  );
}
