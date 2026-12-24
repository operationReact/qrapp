import { useCart } from "../context/CartContext";
import { useLocation as useRouterLocation } from "@tanstack/react-router";
import { Button } from "./ui/button";
import { FoodCourtCard } from "@/components/FoodCourtCard";
import CartItem from "./shared/CartItem";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./ui/sheet";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "./ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Empty, EmptyDescription, EmptyHeader } from "./ui/empty";
import ComboProgressBanner from "@/components/ComboProgressBanner";
import { useByocDiscount } from "@/hooks/useByocDiscount";
import CartRecommendations from "@/components/CartRecommendations";
import { formatCurrency } from "@/lib/utils";


function CartContent({ onClose, isOpen }) {
  const {
    cart,
    getTotal,
    addItem,
    decreaseItem,
    removeItem,
    appliedPromotion,
    byocDiscount,
    getTotalAfterDiscount,
  } = useCart();
  const navigate = useNavigate();

  const total              = getTotal();
  const totalAfterDiscount = getTotalAfterDiscount();
  const discount           = Math.max(0, total - totalAfterDiscount);

  // BYOC progress
  const { campaigns: byocCampaigns } = useByocDiscount(cart, isOpen);
  const primaryCampaign = byocCampaigns[0] ?? null;

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin]">
        <div className="px-4">
          {cart.length > 0 && <FoodCourtCard />}
          {cart.length === 0 && (
            <Empty className="p-4 border mb-4">
              <EmptyHeader>
                <EmptyDescription>Your cart is empty</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {cart.map((item) => (
            <CartItem
              item={item}
              key={item.lineKey ?? item.id}
              addItem={addItem}
              decreaseItem={decreaseItem}
              removeItem={removeItem}
            />
          ))}
        </div>

        {/* Smart upsell — ONE section, session-gated */}
        {cart.length > 0 && (
          <CartRecommendations open={isOpen} />
        )}


        {/* BYOC combo progress */}
        {cart.length > 0 && primaryCampaign && (
          <div className="px-4 pb-3">
            <ComboProgressBanner campaign={primaryCampaign} />
          </div>
        )}
      </div>

      {/* ── Sticky checkout footer — always visible ── */}
      <div className="shrink-0 border-t pt-3 pb-6 px-4 mt-auto bg-card">
        {/* Savings banner */}
        {discount > 0 && (
          <div className="flex items-center justify-between mb-2.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-100">
            <span className="text-xs font-medium text-emerald-700">
              🎉 You Save
            </span>
            <span className="text-sm font-bold text-emerald-700">
              {formatCurrency(discount)}
              {appliedPromotion && (
                <span className="ml-1 text-[10px] font-normal text-emerald-600">
                  · {appliedPromotion.code ?? "offer"}
                </span>
              )}
              {!appliedPromotion && byocDiscount && (
                <span className="ml-1 text-[10px] font-normal text-emerald-600">
                  · combo deal
                </span>
              )}
            </span>
          </div>
        )}

        {/* Total row */}
        <div className="flex items-center justify-between pb-3">
          <div className="text-muted-foreground flex gap-2 items-center font-medium text-sm">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              fill="currentColor"
              viewBox="0 0 24 24"
            >
              <path d="M21 11h-3V5c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v13c0 1.65 1.35 3 3 3h14c1.65 0 3-1.35 3-3v-6c0-.55-.45-1-1-1m-7 6h-3v-2h3zm0-4H6v-2h8zm0-4H6V7h8zm6 9c0 .55-.45 1-1 1s-1-.45-1-1v-5h2z" />
            </svg>
            Total
          </div>
          <div className="font-bold text-xl">{formatCurrency(totalAfterDiscount)}</div>
        </div>

        <Button
          size="lg"
          onClick={() => {
            onClose();
            navigate({ to: "/cart" });
          }}
          className="w-full h-12 font-medium! text-base!"
        >
          Proceed to Checkout →
        </Button>
      </div>
    </>
  );
}

function MobileCart({ open, onClose }) {
  return (
    <Drawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      direction="bottom"
    >
      <DrawerContent className="max-h-[85vh] flex flex-col">
        <DrawerHeader className="py-2.5 px-4 shrink-0">
          <div className="flex items-center justify-between">
            <DrawerTitle className="text-base font-semibold">
              Your Cart
            </DrawerTitle>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              className="shrink-0"
            >
              <X className="size-4" />
            </Button>
          </div>
          <DrawerDescription className="sr-only">
            Review items before checkout
          </DrawerDescription>
        </DrawerHeader>
        <CartContent onClose={onClose} isOpen={open} />
      </DrawerContent>
    </Drawer>
  );
}

function DesktopCart({ open, onClose }) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        showCloseButton={true}
        className="h-full w-96 flex flex-col"
      >
        <SheetHeader className="shrink-0 pb-2 pt-1">
          <SheetTitle className="text-base font-semibold">Your Cart</SheetTitle>
        </SheetHeader>
        <CartContent onClose={onClose} isOpen={open} />
      </SheetContent>
    </Sheet>
  );
}

export default function OffCanvasCart() {
  const { openDrawer, drawerOpen, closeDrawer } = useCart();
  const location = useRouterLocation();
  const { isAdmin } = useAuth();
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  function closeDrawerAndNavigate() {
    closeDrawer();
    // Replace, so going back does not open the cart again.
    navigate({ to: ".", resetScroll: false, replace: true });
  }

  useEffect(() => {
    if (location.hash === "cart") {
      openDrawer();
    } else {
      closeDrawer();
    }
  }, [location.hash, location.pathname, closeDrawer, openDrawer]);

  if (isAdmin) return null;

  if (location && location.pathname && location.pathname.startsWith("/cart"))
    return null;

  if (isMobile) {
    return <MobileCart open={drawerOpen} onClose={closeDrawerAndNavigate} />;
  }

  return <DesktopCart open={drawerOpen} onClose={closeDrawerAndNavigate} />;
}
