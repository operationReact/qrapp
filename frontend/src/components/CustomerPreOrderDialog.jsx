import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, Navigate } from "@tanstack/react-router";
import { PREORDER_LAUNCHED,eligiblePreOrderItems,readPreOrderDraft,savePreOrderDraft,clearPreOrderDraft } from "@/lib/preOrderFlow";
import { groupPreOrderMenu,pruneCartForPeriod,servedInPeriod } from "@/lib/preOrderMenu";
import "@/styles/pre-order-experience.css";
import PreOrderSchedulePicker,{usePreOrderSchedule,pickupLabel} from "@/components/PreOrderSchedulePicker";
import { toast } from "sonner";
import { createPreOrder,cancelMyOrder } from "@/services/order-service";
import { walletGetBalance } from "@/services/wallet-service";
import { preOrderItemsOptions } from "@/query/options/orders";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  CalendarCheckIcon,
  PhoneIcon,
  MinusIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  WalletIcon,
  CreditCardIcon,
  InfoIcon,
} from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "@/context/LocationContext";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { paymentConfigOptions } from "@/query/options/orders";

// ── Razorpay loader ───────────────────────────────────────────────────────────
function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

function formatCurrency(n) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n ?? 0);
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function CustomerPreOrderDialog(props) {
  if (!PREORDER_LAUNCHED) return props.open ? <Navigate to="/pre-orders" replace /> : null;
  return <LiveCustomerPreOrderDialog {...props}/>;
}

function LiveCustomerPreOrderDialog({
  initialItem,
  open,
  onOpenChange,
  asPage = false,
}) {
  const { user, socialIdentity } = useAuth();
  const { activeLocationId } = useLocation();
  const navigate = useNavigate();
  const { data: rawItems = [], isLoading, isError, refetch } = useQuery({...preOrderItemsOptions(activeLocationId),enabled:open && !!activeLocationId});
  const { data: paymentConfig, isLoading: paymentConfigLoading, isError:paymentConfigError,refetch:retryPaymentConfig } = useQuery(
    {...paymentConfigOptions(activeLocationId),enabled:open && !!activeLocationId},
  );

  const allItems=useMemo(()=>eligiblePreOrderItems(rawItems,activeLocationId),[rawItems,activeLocationId]);
  const schedule = usePreOrderSchedule(activeLocationId,sessionStorage.getItem("bb-preorder-pickup:"+activeLocationId));
  useEffect(()=>{if(schedule.scheduledAt&&activeLocationId)sessionStorage.setItem("bb-preorder-pickup:"+activeLocationId,schedule.scheduledAt)},[schedule.scheduledAt,activeLocationId]);
  const {scheduledAt} = schedule;
  const scheduledLabel = pickupLabel(scheduledAt);
  const [diet,setDiet]=useState("ALL");
  const [search,setSearch]=useState("");
  const [activeSection,setActiveSection]=useState("");
  const periodId=schedule.periodId;
  const sections=useMemo(()=>groupPreOrderMenu(allItems,{periodId,diet,search}),[allItems,periodId,diet,search]);
  const shownCount=sections.reduce((n,s)=>n+s.items.length,0);
  const jumpTo=key=>{setActiveSection(key);document.getElementById("preorder-cat-"+key)?.scrollIntoView({behavior:"smooth",block:"start"});};

  const [quantities, setQuantities] = useState(() =>
    initialItem ? { [initialItem.id]: 1 } : readPreOrderDraft(activeLocationId),
  );
  const [phone, setPhone] = useState(user?.phone ?? "");
  const pendingSocial=!user?.token&&Boolean(socialIdentity);
  const needsLogin=!user?.token&&!pendingSocial;
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("RAZORPAY");
  const [walletBalance, setWalletBalance] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [draftLocation,setDraftLocation]=useState(activeLocationId);
  if(draftLocation!==activeLocationId){setDraftLocation(activeLocationId);setQuantities(readPreOrderDraft(activeLocationId));}
  useEffect(()=>{if(activeLocationId&&asPage)savePreOrderDraft(activeLocationId,quantities)},[activeLocationId,quantities,asPage]);

  // Reset when different item clicked
  const [lastInitial, setLastInitial] = useState(initialItem?.id);
  if (initialItem?.id !== lastInitial) {
    setLastInitial(initialItem?.id);
    setQuantities(initialItem ? { [initialItem.id]: 1 } : {});
  }

  // Load wallet balance when logged in
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!user?.token) {
        setWalletBalance(null);
        return;
      }
      walletGetBalance()
        .then((r) => setWalletBalance(Number(r?.balance ?? 0)))
        .catch(() => setWalletBalance(null));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user?.token, open]);

  const setQty = (itemId, delta) => {
    setQuantities((prev) => {
      const next = (prev[itemId] ?? 0) + delta;
      if (next <= 0) {
        const { [itemId]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [itemId]: next };
    });
  };

  // A dish not served at the newly chosen meal period can't be pre-ordered for it.
  const handleTimeChange=slot=>{
    if(!slot?.period)return;
    const {kept,removed}=pruneCartForPeriod(quantities,allItems,slot.period);
    if(!removed.length)return;
    setQuantities(kept);
    const name=schedule.schedule?.periods?.find(p=>p.id===slot.period)?.name?.toLowerCase()||"this time";
    toast.info(`${removed.join(", ")} ${removed.length>1?"aren't":"isn't"} served at ${name}, so ${removed.length>1?"they were":"it was"} removed.`);
  };

  const selectedItems = useMemo(
    () =>
      Object.entries(quantities)
        .filter(([, q]) => q > 0)
        .map(([id, q]) => {
          const item = allItems.find((i) => String(i.id) === String(id));
          return item && servedInPeriod(item, periodId) ? { item, qty: q } : null;
        })
        .filter(Boolean),
    [quantities, allItems, periodId],
  );

  const grandTotal = useMemo(
    () =>
      selectedItems.reduce(
        (s, { item, qty }) => s + (item.price ?? 0) * qty,
        0,
      ),
    [selectedItems],
  );

  const canPayWallet =
    walletBalance !== null && walletBalance >= grandTotal && grandTotal > 0;
  const walletEnabled = paymentConfig?.walletEnabled === true;
  const razorpayEnabled = paymentConfig?.razorpayEnabled === true;
  const effectivePaymentMethod = paymentConfig
    ? paymentMethod === "WALLET" && walletEnabled && canPayWallet
      ? "WALLET"
      : razorpayEnabled
        ? "RAZORPAY"
        : walletEnabled && canPayWallet
          ? "WALLET"
          : ""
    : paymentMethod;
  const isValid = Boolean(activeLocationId) && schedule.valid && (needsLogin || pendingSocial || /^(?:\+91|91)?[6-9]\d{9}$/.test((user?.phone||phone).trim())) && selectedItems.length > 0 && !isError && !isLoading;

  const handleCheckout = async () => {
    if (!isValid || submitting) return;
    if(needsLogin){savePreOrderDraft(activeLocationId,quantities);onOpenChange?.(false);navigate({to:"/login",state:{from:"/pre-orders"}});return;}
    if(pendingSocial){savePreOrderDraft(activeLocationId,quantities);onOpenChange?.(false);navigate({to:"/register",state:{from:"/pre-orders"}});return;}
    if(paymentConfigLoading || !paymentConfig || !effectivePaymentMethod) return;
    setSubmitting(true);
    let paymentOpen=false;
    try {
      if(effectivePaymentMethod === "RAZORPAY" && (!(await loadRazorpayScript()) || !window.Razorpay)) { toast.error("Could not open online payment."); return; }
      const res = await createPreOrder({
        phone: (user?.phone||phone).trim(),
        scheduledAt,
        paymentMethod: effectivePaymentMethod,
        locationId: activeLocationId,
        customerNote: note.trim() || undefined,
        items: selectedItems.map(({ item, qty }) => ({
          itemId: item.id,
          quantity: qty,
        })),
      });

      if (effectivePaymentMethod === "WALLET") {
        clearPreOrderDraft(activeLocationId);
        if(!asPage)onOpenChange(false);
        navigate({
          to: "/success",
          state: {
            paymentMethod: "WALLET",preOrder:true,scheduledLabel,
            orderNumber: res?.orderNumber,
            orderId: res?.orderId,
          },
        });
        return;
      }

      // Razorpay
      const { payment } = res;
      const rzpOrderId =
        payment?.rzpOrderId || payment?.orderId || payment?.order_id;
      if (!rzpOrderId || String(rzpOrderId).startsWith("mock_rzp_")) {
        toast.error("Payment preparation failed. Please try again.");
        return;
      }

      if (!(await loadRazorpayScript()) || !window.Razorpay) {
        toast.error("Could not open online payment. Please check your connection.");
        return;
      }
      let paymentFinished=false;
      const rzp = new window.Razorpay({
        key: payment.key,
        order_id: rzpOrderId,
        modal:{ondismiss:()=>{setSubmitting(false);if(!paymentFinished&&res?.orderId)cancelMyOrder(res.orderId).catch(()=>toast.info("Check My Orders for the payment status."));}},
        handler: () => {
          paymentFinished=true;
          setSubmitting(false);
          clearPreOrderDraft(activeLocationId);
          if(!asPage)onOpenChange(false);
          navigate({
            to: "/success",
            state: {
              paymentMethod: "RAZORPAY",preOrder:true,scheduledLabel,
              orderNumber: res?.orderNumber,
              orderId: res?.orderId,
            },
          });
        },
      });
      rzp.on("payment.failed", (e) => {
        toast.error(
          "Payment failed: " + (e?.error?.description ?? "Unknown error"),
        );
      });
      rzp.open();
      paymentOpen=true;
    } catch (err) {
      const msg =
        err?.response?.data?.message || err?.response?.data?.error ||
        err?.message ||
        "Failed to place pre-order";
      toast.error(msg);
    } finally {
      if(!paymentOpen)setSubmitting(false);
    }
  };

  const Header=asPage?"header":DialogHeader, Title=asPage?"h1":DialogTitle, Footer=asPage?"footer":DialogFooter;
  const body=<>
        <Header className="bb-preorder-heading">
          {asPage&&<Link to="/" className="bb-preorder-back">‹ Back to menu</Link>}
          <span className="bb-preorder-kicker">PRE-ORDER MENU</span><img className="bb-preorder-live-art" src="/premium-artwork/preorder-hero.webp" alt=""/>
          <Title className="flex items-center gap-2 text-xl font-bold">
            <CalendarCheckIcon className="size-5 text-primary" weight="fill" />
            Place Pre-Order
          </Title>
          <p>Your next meal, planned perfectly. Pick a future date and time for fresh pickup.</p>
        </Header>

        <div className="bb-preorder-body flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <PreOrderSchedulePicker model={schedule} onTimeChange={handleTimeChange}/>

          {/* Items, grouped by the same menu categories as the home page */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-zinc-700">
                {periodId&&schedule.period?`${schedule.period.name} menu`:"Pre-order menu"} · {shownCount} {shownCount===1?"dish":"dishes"}
              </h2>
            </div>
            <div className="bb-preorder-menu-bar">
              <label className="bb-preorder-search"><MagnifyingGlassIcon size={16} aria-hidden="true"/><input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={e=>setSearch(e.target.value)}/></label>
              <div className="bb-booking-filters" role="group" aria-label="Diet">{[["ALL","All"],["VEG","Veg"],["NONVEG","Non-veg"]].map(([key,label])=><button type="button" key={key} aria-pressed={diet===key} onClick={()=>setDiet(key)}>{label}</button>)}</div>
              {sections.length>1&&<nav className="bb-preorder-cats" aria-label="Menu categories">{sections.map(sec=><button type="button" key={sec.key} aria-pressed={activeSection===sec.key} onClick={()=>jumpTo(sec.key)}>{sec.name} <span>{sec.items.length}</span></button>)}</nav>}
            </div>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 rounded-lg" />
                ))}
              </div>
            ) : isError ? (
              <div role="alert" className="rounded-lg border p-3 text-sm">Could not load pre-order items. <Button variant="link" onClick={()=>refetch()}>Retry</Button></div>
            ) : allItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-sm text-zinc-400">
                No pre-order items available right now.
              </div>
            ) : !sections.length ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-sm text-zinc-500">
                {search||diet!=="ALL"?"No dishes match. Try another search or filter.":"No dishes are served at this time. Please pick another time."}
              </div>
            ) : sections.map(sec=>(
              <section key={sec.key} id={"preorder-cat-"+sec.key} className="bb-preorder-section">
                <h3>{sec.name} <span>· {sec.items.length}</span></h3>
                <div className="bb-preorder-item-list">
                {sec.items.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "bb-preorder-item flex items-center gap-3 px-3 py-3 transition-colors",
                        qty > 0 && "bg-primary/5",
                      )}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt=""
                          className="size-16 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="size-16 rounded-xl bg-zinc-100 shrink-0" aria-hidden="true"/>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start gap-1.5">
                          {item.isVeg!=null&&<span className={cn("bb-diet-mark",item.isVeg?"is-veg":"is-nonveg")} role="img" aria-label={item.isVeg?"Veg":"Non-veg"}/>}
                          <span className="text-sm font-semibold text-zinc-800 break-words">
                            {item.name}
                          </span>
                        </div>
                        <span className="text-xs text-zinc-500">
                          {formatCurrency(item.price)}
                        </span>
                      </div>
                      {qty>0?<div className="bb-qty-stepper shrink-0">
                        <button type="button" aria-label={"Remove one "+item.name} onClick={() => setQty(item.id, -1)}><MinusIcon weight="bold"/></button>
                        <span aria-live="polite">{qty}</span>
                        <button type="button" aria-label={"Add one more "+item.name} onClick={() => setQty(item.id, 1)}><PlusIcon weight="bold"/></button>
                      </div>:<button type="button" className="bb-add-button shrink-0" aria-label={"Add one "+item.name} onClick={() => setQty(item.id, 1)}>ADD</button>}
                    </div>
                  );
                })}
                </div>
              </section>
            ))}
          </div>

          {allItems.length>0&&<>
          {/* Phone */}
          {!pendingSocial&&!needsLogin&&<div className="space-y-1.5">
            <label htmlFor="preorder-phone" className="text-xs font-semibold text-zinc-600 flex items-center gap-1">
              <PhoneIcon className="size-3.5" weight="fill" />
              Your phone number
            </label>
            <input
              id="preorder-phone"
              type="tel"
              value={user?.phone||phone}
              readOnly={!!user?.phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>}
          {/* Note */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-600">
              Special instructions{" "}
              <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Allergies, preferences…"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm resize-none outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Payment method */}
          {pendingSocial?<p className="text-sm text-muted-foreground">Complete your profile at checkout to continue with payment.</p>:<div className="space-y-1.5">
            <span className="text-xs font-semibold text-zinc-600">
              Payment method
            </span>
            <div className="grid mt-2 grid-cols-2 gap-2">
              {paymentConfigLoading && (
                <p className="col-span-2 text-sm text-zinc-500">
                  Loading payment methods...
                </p>
              )}
              {paymentConfigError&&<button type="button" className="col-span-2 text-sm text-primary underline" onClick={()=>retryPaymentConfig()}>Payment methods unavailable. Retry</button>}
              {!paymentConfigLoading && !paymentConfigError && !razorpayEnabled && !walletEnabled && (
                <p className="col-span-2 text-sm text-red-600">
                  No payment methods are currently available for this location.
                </p>
              )}
              {/* Razorpay */}
              {!paymentConfigLoading && razorpayEnabled && <button
                onClick={() => setPaymentMethod("RAZORPAY")}
                className={cn(
                  "flex items-center gap-2 rounded-sm border px-3 py-2.5 text-sm font-medium transition-colors",
                  paymentMethod === "RAZORPAY"
                    ? "border-primary/40 bg-primary/5 text-primary"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
                )}
              >
                <CreditCardIcon
                  className={cn(
                    "size-4",
                    paymentMethod === "RAZORPAY"
                      ? "text-primary"
                      : "text-zinc-400",
                  )}
                  weight="fill"
                />
                <span>Pay Online</span>
              </button>}
              {/* Wallet */}
              {!paymentConfigLoading && walletEnabled && <button
                onClick={() => user?.token && setPaymentMethod("WALLET")}
                disabled={!user?.token || !canPayWallet}
                className={cn(
                  "flex flex-col items-start rounded-sm border px-3 py-2 text-sm font-medium transition-colors",
                  paymentMethod === "WALLET"
                    ? "border-primary/40 bg-primary/5 text-primary"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50",
                  (!user?.token || !canPayWallet) &&
                    "opacity-50 cursor-not-allowed",
                )}
              >
                <div className="flex items-center gap-2">
                  <WalletIcon
                    className={cn(
                      "size-4",
                      paymentMethod === "WALLET"
                        ? "text-primary"
                        : "text-zinc-400",
                    )}
                    weight="fill"
                  />
                  <span>Wallet</span>
                </div>
                {walletBalance !== null && (
                  <span className="text-[10px] text-zinc-400 mt-0.5">
                    Bal: {formatCurrency(walletBalance)}
                    {!canPayWallet && grandTotal > 0 && " (insufficient)"}
                  </span>
                )}
              </button>}
            </div>
          </div>

          }
          {/* Info */}
          <div className="flex items-start gap-2 text-xs text-zinc-400">
            <InfoIcon className="size-3.5 shrink-0 mt-0.5" weight="fill" />
            <span>
              Track confirmation, preparation and pickup in My Orders.
            </span>
          </div>
          </>}
        </div>

        {/* Footer */}
        <Footer className="bb-preorder-footer px-4 py-3 border-t shrink-0 flex flex-row items-center justify-between! gap-3">
          <div className="text-sm">
            {selectedItems.length > 0 ? (
              <div className="flex items-center gap-2">
                <Badge className="bg-primary/10 text-primary border-primary/20">
                  {selectedItems.reduce((a, { qty }) => a + qty, 0)} items
                </Badge>
                <span className="font-semibold text-zinc-700">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            ) : (
              <span className="text-zinc-400 text-xs">No items selected</span>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => asPage?navigate({to:"/"}):onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!isValid || submitting || (!pendingSocial&&!needsLogin&&(paymentConfigLoading || !paymentConfig || !effectivePaymentMethod))}
              className="bg-primary hover:bg-primary text-white gap-1.5"
              data-testid="preorder-checkout"
              onClick={handleCheckout}
            >
              <CalendarCheckIcon className="size-4" weight="fill" />
              {submitting
                ? "Processing…"
                : selectedItems.length>0&&!schedule.valid ? "Pick a pickup time" : needsLogin ? "Sign in to pre-order" : pendingSocial ? "Complete profile" : effectivePaymentMethod === "WALLET"
                  ? "Pay & Pre-Order"
                  : "Pay Online"}
            </Button>
          </div>
        </Footer>
  </>;
  return asPage?<main className="bb-preorder-page">{body}</main>:<Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="bb-preorder-modal flex max-h-[92dvh] flex-col gap-0 p-0 overflow-hidden">{body}</DialogContent></Dialog>;
}
