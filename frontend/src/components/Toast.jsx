import { useLocation } from "@tanstack/react-router";
import { useCart } from "../context/CartContext";
import { useEffect, useRef, useState } from "react";
import { useIsMobile } from "@/hooks/use-mobile";

export default function Toast() {
  const { lastAdded } = useCart();
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState(null);
  const rafRef = useRef(null);
  const hideTimerRef = useRef(null);
  const { pathname } = useLocation();

  const isMobile = useIsMobile();
  const raiseBottomForCheckoutBar = isMobile && pathname === "/cart";
  const storefront = pathname === "/";

  useEffect(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);

    const timer = window.setTimeout(() => {
      if (lastAdded) {
        setText(lastAdded);
        rafRef.current = requestAnimationFrame(() => setVisible(true));
        return;
      }

      if (text) {
        setVisible(false);
        hideTimerRef.current = setTimeout(() => setText(null), 300);
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [lastAdded, text]);

  if (!text) return null;

  return (
    <div
      data-testid="cart-added-toast"
      style={storefront ? {top:"max(12px, env(safe-area-inset-top))",bottom:"auto",left:"12px",right:"12px",width:"auto",maxWidth:"320px",margin:"0 auto"} : { bottom: raiseBottomForCheckoutBar ? "140px" : pathname === "/search" && isMobile ? "calc(var(--app-mobile-menu-height) + 90px + env(safe-area-inset-bottom))" : undefined }}
      className="pointer-events-none fixed bottom-mobile-nav md:bottom-24 inset-x-0 mx-auto z-50 md:w-[calc(100vw-1.5rem)] max-w-md md:bottom-6 md:left-auto md:right-6 md:w-auto md:max-w-none md:translate-x-0"
    >
      <div
        className={`pointer-events-none bg-white min-h-[52.8px] md:min-h-[auto] flex gap-3 ${storefront ? "rounded-xl border shadow-md" : "rounded-t-2xl md:rounded-xl border border-b-0 md:border-b md:shadow-sm"} px-4 py-3 text-black border-gray-200 transition-all duration-300 ease-out ${visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`}
        role="status"
        aria-live="polite"
      >
        <svg
          width="36"
          height="36"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="flex-shrink-0 hidden md:inline"
        >
          <defs>
            <linearGradient id="g1" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stopColor="#ffb347" />
              <stop offset="100%" stopColor="#ff5e62" />
            </linearGradient>
            <linearGradient id="g2" x1="0" x2="1">
              <stop offset="0%" stopColor="#2f855a" />
              <stop offset="100%" stopColor="#2b6cb0" />
            </linearGradient>
          </defs>
          <g>
            <path
              d="M32 8c-2 6-8 8-8 14 0 6 8 10 8 10s8-4 8-10c0-6-6-8-8-14z"
              fill="url(#g1)"
            />
            <path d="M12 44c4 6 12 10 20 10s16-4 20-10H12z" fill="url(#g2)" />
          </g>
        </svg>

        <div className="min-w-0 flex flex-col justify-center">
          <span className="font-medium hidden md:block">
            Item added to cart
          </span>
          <span className="truncate text-sm text-foreground md:text-muted-foreground empty:hidden">
            <span className="font-medium md:font-normal">{text}</span>
            <span className="md:hidden"> added to cart</span>
          </span>
        </div>
      </div>
    </div>
  );
}
