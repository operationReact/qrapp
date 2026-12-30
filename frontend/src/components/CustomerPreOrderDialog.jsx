import FastImage from "@/components/shared/FastImage";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, Navigate } from "@tanstack/react-router";
import { canUsePhonePe, openPhonePe } from "@/lib/phonePe";
import { PREORDER_LAUNCHED,eligiblePreOrderItems,readPreOrderDraft,savePreOrderDraft,clearPreOrderDraft } from "@/lib/preOrderFlow";
import { groupPreOrderMenu,pruneCartForPeriod,servedInPeriod } from "@/lib/preOrderMenu";
import "@/styles/pre-order-experience.css";
import PreOrderSchedulePicker,{usePreOrderSchedule,pickupLabel} from "@/components/PreOrderSchedulePicker";
import { toast } from "sonner";
import { createPreOrder,cancelMyOrder } from "@/services/order-service";
import { chargesMoreThanShown,isCartOutdated } from "@/lib/cartCheck";
import { walletGetBalance } from "@/services/wallet-service";
import { preOrderItemsOptions } from "@/query/options/orders";
import { Button } from "@/components/ui/button";
import { ChevronLeft, MapPin, UtensilsCrossed, CalendarDays, Clock3, ShoppingBag, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  MinusIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  WalletIcon,
  CreditCardIcon, DeviceMobileIcon,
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
    minimumFractionDigits: Number.isInteger(Number(n ?? 0)) ? 0 : 2,
    maximumFractionDigits: 2,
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
  const { activeLocationId, activeLocation } = useLocation();
  const navigate = useNavigate();
  const { data: rawItems = [], isLoading, isError, refetch } = useQuery({...preOrderItemsOptions(activeLocationId),enabled:open && !!activeLocationId});
  const { data: paymentConfig, isLoading: paymentConfigLoading, isError:paymentConfigError,refetch:retryPaymentConfig } = useQuery(
    {...paymentConfigOptions(activeLocationId),enabled:open && !!activeLocationId},
  );

  const allItems=useMemo(()=>eligiblePreOrderItems(rawItems,activeLocationId),[rawItems,activeLocationId]);
  const schedule = usePreOrderSchedule(activeLocationId,sessionStorage.getItem("bb-preorder-pickup:"+activeLocationId),true);
  useEffect(()=>{if(schedule.scheduledAt&&activeLocationId)sessionStorage.setItem("bb-preorder-pickup:"+activeLocationId,schedule.scheduledAt)},[schedule.scheduledAt,activeLocationId]);
  const {scheduledAt} = schedule;
  const scheduledLabel = pickupLabel(scheduledAt);
  const [diet,setDiet]=useState("ALL");
  const [search,setSearch]=useState("");
  const [review,setReview]=useState(false);
  const mealCounts=useMemo(()=>Object.fromEntries((schedule.schedule?.periods||[]).map(p=>[p.id,allItems.filter(i=>servedInPeriod(i,p.id)).length])),[allItems,schedule.schedule?.periods]);
  const periodId=schedule.periodId;
  const sections=useMemo(()=>groupPreOrderMenu(allItems,{periodId,diet,search}),[allItems,periodId,diet,search]);
  const shownCount=sections.reduce((n,s)=>n+s.items.length,0);


  const [quantities, setQuantities] = useState(() =>
    initialItem ? { [initialItem.id]: 1 } : readPreOrderDraft(activeLocationId),
  );
  const phone=(user?.phone||user?.info?.phone||"").trim();
  const pendingSocial=!user?.token&&Boolean(socialIdentity);
  const needsLogin=!user?.token&&!pendingSocial;

  const [paymentMethod, setPaymentMethod] = useState("RAZORPAY");
  const [walletBalance, setWalletBalance] = useState(null);
  const queryClient = useQueryClient();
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
      const next = Math.min(100,(prev[itemId] ?? 0) + delta);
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
  const phonepeEnabled = paymentConfig?.phonepeEnabled === true && canUsePhonePe();
  const effectivePaymentMethod = paymentConfig
    ? paymentMethod === "WALLET" && walletEnabled && canPayWallet
      ? "WALLET"
      : phonepeEnabled && (paymentMethod === "PHONEPE" || !razorpayEnabled)
        ? "PHONEPE"
        : razorpayEnabled
        ? "RAZORPAY"
        : walletEnabled && canPayWallet
          ? "WALLET"
          : ""
    : paymentMethod;
  const isValid = Boolean(activeLocationId) && schedule.valid && selectedItems.length > 0 && !isError && !isLoading;

  const handleCheckout = async () => {
    if (!isValid || submitting) return;
    if(needsLogin){savePreOrderDraft(activeLocationId,quantities);onOpenChange?.(false);navigate({to:"/login",state:{from:"/pre-orders"}});return;}
    if(pendingSocial){savePreOrderDraft(activeLocationId,quantities);onOpenChange?.(false);navigate({to:"/register",state:{from:"/pre-orders"}});return;}
    if(!/^(?:\+91|91)?[6-9]\d{9}$/.test(phone)){toast.error("Verify your mobile number in your profile before pre-ordering.");navigate({to:"/profile"});return;}
    if(paymentConfigLoading || !paymentConfig || !effectivePaymentMethod) return;
    setSubmitting(true);
    let paymentOpen=false;
    try {
      if(effectivePaymentMethod === "RAZORPAY" && (!(await loadRazorpayScript()) || !window.Razorpay)) { toast.error("Could not open online payment."); return; }
      const res = await createPreOrder({
        phone,
        scheduledAt,
        paymentMethod: effectivePaymentMethod,
        locationId: activeLocationId,
        expectedTotal: Number(grandTotal.toFixed(2)),
        items: selectedItems.map(({ item, qty }) => ({
          itemId: item.id,
          quantity: qty,
        })),
      });

      if (effectivePaymentMethod === "WALLET") {
        queryClient.invalidateQueries({ queryKey: ["wallet"] });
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

      const { payment } = res;
      if (chargesMoreThanShown(payment?.amount, grandTotal)) {
        cancelMyOrder(res.orderId).catch(()=>{});
        refetch();
        toast.error("The price of your order has changed, so nothing was charged. Check the new total and try again.");
        return;
      }
      if (effectivePaymentMethod === "PHONEPE") {
        openPhonePe(payment, { kind: "PREORDER", locationId: activeLocationId, scheduledLabel });
        paymentOpen=true;
        return;
      }

      // Razorpay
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
      if(isCartOutdated(err))refetch();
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
  const count=selectedItems.reduce((sum,{qty})=>sum+qty,0);
  const back=()=>review?setReview(false):asPage?navigate({to:"/"}):onOpenChange?.(false);
  const body=<>
    <Header className="bb-compact-header">
      <button type="button" aria-label="Back" className="bb-compact-back" onClick={back} disabled={submitting}><ChevronLeft size={21}/></button>
      <div><Title>{review?"Review order":"Pre-order"}</Title><small><MapPin size={12}/>{activeLocation?.name||"Food court"}</small></div>
      <img src="/bro-logo.png" alt="Bro & Bro"/>
    </Header>
    <div className="bb-compact-body">
    {!review?<><PreOrderSchedulePicker model={schedule} mealCounts={mealCounts} onPeriodChange={id=>handleTimeChange({period:id})} onTimeChange={handleTimeChange}/>
      <div className="bb-compact-menu">
        <div className="bb-compact-filters"><label><MagnifyingGlassIcon size={16}/><input type="search" aria-label="Search dishes" placeholder="Search dishes" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <div role="group" aria-label="Diet">{[["ALL","All"],["VEG","Veg"],["NONVEG","Non-veg"]].map(([key,label])=><button type="button" key={key} aria-pressed={diet===key} onClick={()=>setDiet(key)}>{key!=="ALL"&&<span className={cn("bb-diet-mark",key==="VEG"?"is-veg":"is-nonveg")}/>} {label}</button>)}</div></div>
        <div className="bb-compact-menu-head"><h2>{schedule.period?.name||"Pre-order"} menu</h2><small>{shownCount} {shownCount===1?"dish":"dishes"}</small></div>
        {isLoading?<div className="bb-compact-grid">{[1,2,3,4].map(i=><Skeleton key={i} className="h-40 rounded-xl"/>)}</div>:isError?<div role="alert">Could not load menu. <Button variant="link" onClick={()=>refetch()}>Retry</Button></div>:!shownCount?<div className="bb-compact-empty">{search||diet!=="ALL"?"No dishes match your filters.":"No dishes available for this meal."}</div>:<div className="bb-compact-grid">
          {sections.flatMap(sec=>sec.items).map(item=>{const qty=quantities[item.id]||0;return <article key={item.id} className="bb-compact-dish">
            <div className="bb-compact-photo"><UtensilsCrossed size={28}/>{item.imageUrl&&<FastImage src={item.imageUrl} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true}}/>}
            {item.isVeg!=null&&<span className="bb-compact-diet"><span className={cn("bb-diet-mark",item.isVeg?"is-veg":"is-nonveg")} role="img" aria-label={item.isVeg?"Veg":"Non-veg"}/></span>}</div>
            <div className="bb-compact-dish-copy"><h3>{item.name}</h3><div><strong>{formatCurrency(item.price)}</strong>{qty>0?<div className="bb-compact-step"><button type="button" aria-label={"Remove one "+item.name} onClick={()=>setQty(item.id,-1)}><MinusIcon/></button><span>{qty}</span><button type="button" disabled={qty>=100} aria-label={"Add one more "+item.name} onClick={()=>setQty(item.id,1)}><PlusIcon/></button></div>:<button type="button" className="bb-compact-add" aria-label={"Add one "+item.name} onClick={()=>setQty(item.id,1)}>ADD +</button>}</div></div>
          </article>})}
        </div>}
      </div></>:<div className="bb-review-v2">
        <section className="bb-review-pickup">
          <div className="bb-review-icon"><CalendarDays size={21}/></div>
          <div className="bb-review-pickup-copy"><span>Scheduled pickup</span><strong>{scheduledLabel || "Choose a pickup time"}</strong><small>{schedule.period?.name} · IST</small></div>
          <button className="bb-review-edit" type="button" onClick={()=>setReview(false)} disabled={submitting}>Edit</button>
          {!schedule.valid&&<p role="alert">Pickup is no longer available. Edit your pickup time.</p>}
        </section>
        <section className="bb-review-items">
          <div className="bb-review-heading"><h2><ShoppingBag size={17}/> Your order <small>{count}</small></h2><button className="bb-review-edit" type="button" onClick={()=>setReview(false)} disabled={submitting}>Add items</button></div>
          {selectedItems.map(({item,qty})=><article className="bb-review-item" key={item.id}>
            <div className="bb-review-thumb"><UtensilsCrossed size={19}/>{item.imageUrl&&<FastImage src={item.imageUrl} alt="" onError={e=>{e.currentTarget.hidden=true}}/>}</div>
            <div className="bb-review-item-name"><strong>{item.name}</strong><small>{formatCurrency(item.price)} each</small></div>
            <div className="bb-review-item-end"><strong>{formatCurrency(item.price*qty)}</strong><div className="bb-compact-step"><button type="button" aria-label={"Remove one "+item.name} disabled={submitting} onClick={()=>setQty(item.id,-1)}><MinusIcon/></button><span>{qty}</span><button type="button" aria-label={"Add one more "+item.name} disabled={submitting||qty>=100} onClick={()=>setQty(item.id,1)}><PlusIcon/></button></div></div>
          </article>)}
          {!selectedItems.length&&<p className="bb-review-hint">No items selected. Add dishes to continue.</p>}
        </section>
        {!needsLogin&&!pendingSocial&&<section className="bb-review-payment">
          <div className="bb-review-heading"><h2>Payment method</h2><span className="bb-review-secure"><ShieldCheck size={14}/> Secure</span></div>
          {paymentConfigLoading?<p>Loading payment methods…</p>:paymentConfigError?<button type="button" onClick={()=>retryPaymentConfig()}>Payment methods unavailable. Retry</button>:<div className="bb-review-options">
            {razorpayEnabled&&<button type="button" aria-pressed={effectivePaymentMethod==="RAZORPAY"} disabled={submitting} onClick={()=>setPaymentMethod("RAZORPAY")}><CreditCardIcon size={20}/><span><strong>UPI, card or net banking</strong><small>Pay online{phonepeEnabled?" with Razorpay":""}</small></span><i aria-hidden="true"/></button>}
            {phonepeEnabled&&<button type="button" aria-pressed={effectivePaymentMethod==="PHONEPE"} disabled={submitting} onClick={()=>setPaymentMethod("PHONEPE")}><DeviceMobileIcon size={20}/><span><strong>PhonePe</strong><small>Any UPI app or card</small></span><i aria-hidden="true"/></button>}
            {walletEnabled&&<button type="button" aria-pressed={effectivePaymentMethod==="WALLET"} disabled={!canPayWallet||submitting} onClick={()=>setPaymentMethod("WALLET")}><WalletIcon size={20}/><span><strong>Bro &amp; Bro Wallet</strong><small>{formatCurrency(walletBalance)} balance{canPayWallet?"":" · insufficient"}</small></span><i aria-hidden="true"/></button>}
            {!razorpayEnabled&&!phonepeEnabled&&(!walletEnabled||!canPayWallet)&&<p role="alert">No available payment method for this order.</p>}
          </div>}
        </section>}
        <section className="bb-review-bill"><div className="bb-review-heading"><h2>Bill summary</h2></div><div className="bb-compact-line"><span>Item total</span><strong>{formatCurrency(grandTotal)}</strong></div><div className="bb-review-total"><strong>Total payable</strong><strong>{formatCurrency(grandTotal)}</strong></div></section>
        <p className="bb-review-hint"><Clock3 size={14}/> Track your pickup in My Orders.</p>
      </div>}
    </div>
    <Footer className="bb-compact-bottom"><div><strong>{formatCurrency(grandTotal)}</strong><small>{count} {count===1?"item":"items"}{!review&&schedule.period?" · "+schedule.period.name:""}</small></div>
      <Button type="button" data-testid="preorder-checkout" disabled={!isValid||submitting||(review&&!needsLogin&&!pendingSocial&&(paymentConfigLoading||!paymentConfig||!effectivePaymentMethod))} onClick={()=>{if(!review&&!needsLogin&&!pendingSocial){setReview(true);return}handleCheckout()}}>
        {submitting?"Processing…":needsLogin?"Sign in to pre-order":pendingSocial?"Complete profile":review?"Pay "+formatCurrency(grandTotal):"Review order"}
      </Button>
    </Footer>
  </>;
  return asPage?<main className="bb-preorder-page bb-compact-preorder">{body}</main>:<Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="bb-preorder-modal bb-compact-preorder flex max-h-[92dvh] flex-col gap-0 p-0 overflow-hidden">{body}</DialogContent></Dialog>;
}
