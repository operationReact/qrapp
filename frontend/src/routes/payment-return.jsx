import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowCounterClockwiseIcon, CheckCircleIcon, ClockCountdownIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useCart } from "@/context/CartContext";
import { getPhonePePayment } from "@/services/order-service";
import { clearPhonePeCheckout, nextPollDelay, readPhonePeCheckout, returnOutcome } from "@/lib/phonePe";
import { clearPreOrderDraft } from "@/lib/preOrderFlow";
import { formatCurrency } from "@/lib/utils";

export const Route = createFileRoute("/payment-return")({
  validateSearch: (search) => ({ ref: typeof search.ref === "string" ? search.ref : "" }),
  component: PaymentReturnPage,
});

const VIEWS = {
  checking: { Icon: ClockCountdownIcon, tone: "bg-amber-100 text-amber-700", title: "Confirming your payment", text: "Please keep this page open. This usually takes a few seconds." },
  waiting: { Icon: ClockCountdownIcon, tone: "bg-amber-100 text-amber-700", title: "Still waiting for PhonePe", text: "If money left your account, don't pay again. We keep checking and will update this automatically." },
  topup: { Icon: CheckCircleIcon, tone: "bg-green-100 text-green-700", title: "Money added to your wallet", text: "Your new balance is ready to use." },
  failed: { Icon: WarningCircleIcon, tone: "bg-red-100 text-red-700", title: "Payment not completed", text: "Your order was not placed. If any money was debited, PhonePe returns it to you automatically." },
  refunding: { Icon: ArrowCounterClockwiseIcon, tone: "bg-amber-100 text-amber-700", title: "Your refund is on its way", text: "Your payment arrived after the order was cancelled, so we are sending it back to your original payment method." },
  review: { Icon: WarningCircleIcon, tone: "bg-amber-100 text-amber-700", title: "We're checking this payment", text: "Please don't pay again. Contact support with the reference below and we'll sort it out." },
  missing: { Icon: WarningCircleIcon, tone: "bg-red-100 text-red-700", title: "Payment not found", text: "We couldn't find this payment. Check My Orders for your latest order." },
};

function PaymentReturnPage() {
  const { ref: reference } = Route.useSearch();
  // A new payment reference is a new visit, so all polling state starts fresh.
  return <PaymentReturn key={reference} reference={reference} />;
}

function PaymentReturn({ reference }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { clearCart } = useCart();
  const [status, setStatus] = useState(null);
  const [phase, setPhase] = useState(reference ? "polling" : "missing");
  const [round, setRound] = useState(0);
  const [checkout] = useState(() => readPhonePeCheckout(reference));
  const finished = useRef(false);
  const actions = useRef({});
  useEffect(() => { actions.current = { clearCart, navigate, queryClient }; });

  useEffect(() => {
    if (!reference) return undefined;
    let timer;
    let stopped = false;
    let attempt = 0;
    const check = async () => {
      let next = null;
      try {
        next = await getPhonePePayment(reference);
      } catch (error) {
        if (error?.response?.status === 404) {
          if (!stopped) setPhase("missing");
          return;
        }
        // Network trouble says nothing about the payment; keep asking.
      }
      if (stopped) return;
      if (next) setStatus(next);
      if (returnOutcome(next) !== "checking") return;
      const delay = nextPollDelay(attempt++);
      if (delay === null) setPhase("waiting");
      else timer = setTimeout(check, delay);
    };
    check();
    return () => { stopped = true; clearTimeout(timer); };
  }, [reference, round]);

  const outcome = returnOutcome(status);
  const isTopUp = status?.purpose === "WALLET_TOPUP";

  useEffect(() => {
    if (outcome === "checking" || finished.current) return;
    finished.current = true;
    const { clearCart: emptyCart, navigate: go, queryClient: cache } = actions.current;
    clearPhonePeCheckout();
    if (outcome !== "paid") return;
    if (isTopUp) {
      cache.invalidateQueries({ queryKey: ["wallet"] });
      window.dispatchEvent(new Event("wallet:updated"));
      return;
    }
    // Only the browser that started this payment empties its cart, and only once.
    if (checkout?.kind === "CART") emptyCart?.();
    if (checkout?.kind === "PREORDER") clearPreOrderDraft(checkout.locationId);
    go({
      to: "/success",
      replace: true,
      state: {
        paymentMethod: "PHONEPE",
        preOrder: status.preOrder === true,
        scheduledLabel: checkout?.scheduledLabel,
        orderNumber: status.orderNumber,
        orderId: status.orderId,
        awardedCoupons: checkout?.awardedCoupons ?? [],
      },
    });
  }, [outcome, isTopUp, status, checkout]);

  const viewKey = phase === "missing" ? "missing"
    : outcome === "paid" ? (isTopUp ? "topup" : "checking")
      : outcome === "checking" && phase === "waiting" ? "waiting" : outcome;
  const view = VIEWS[viewKey];
  const text = viewKey === "failed" && isTopUp ? "No money was added to your wallet. If any was debited, PhonePe returns it to you automatically." : view.text;
  const retry = isTopUp ? "/wallet" : status?.preOrder ? "/pre-orders" : "/cart";
  const primary = "h-12 w-full";

  return (
    <div className="page-shell bg-background flex w-full min-h-screen justify-center py-6 sm:px-4">
      <div className="w-full max-w-md px-4 grid place-items-center">
        <Card className="w-full" data-testid="payment-return" data-outcome={viewKey}>
          <CardHeader className="text-center">
            <span className={`mx-auto mb-2 grid size-14 place-items-center rounded-full ${view.tone}`}>
              <view.Icon weight="duotone" className={`size-8 ${viewKey === "checking" ? "motion-safe:animate-pulse" : ""}`} aria-hidden="true" />
            </span>
            <div role="status" aria-live="polite">
              <CardTitle className="font-semibold">{view.title}</CardTitle>
              <CardDescription className="mt-1 text-sm">{text}</CardDescription>
            </div>
          </CardHeader>
          {(status || viewKey === "missing") && (
            <CardContent>
              <dl className="grid gap-2 rounded-lg bg-stone-50 p-3 text-sm">
                {status?.amount != null && <div className="flex justify-between gap-4"><dt className="text-stone-600">Amount</dt><dd className="font-semibold">{formatCurrency(Number(status.amount))}</dd></div>}
                {status?.orderNumber && <div className="flex justify-between gap-4"><dt className="text-stone-600">Order</dt><dd className="font-semibold">{status.orderNumber}</dd></div>}
                {["waiting", "review", "missing"].includes(viewKey) && reference && <div><dt className="text-stone-600">Payment reference</dt><dd className="break-all font-mono text-xs">{reference}</dd></div>}
              </dl>
            </CardContent>
          )}
          {viewKey !== "checking" && (
            <CardFooter className="grid gap-3">
              {viewKey === "waiting" && <Button size="lg" className={primary} onClick={() => { setPhase("polling"); setRound((n) => n + 1); }}>Check again</Button>}
              {viewKey === "failed" && <Link to={retry} className={buttonVariants({ size: "lg", className: primary })}>Try again</Link>}
              {viewKey === "topup" && <Link to="/wallet" className={buttonVariants({ size: "lg", className: primary })}>View wallet</Link>}
              <Link to={isTopUp ? "/" : "/orders"} className={buttonVariants({ variant: "outline", size: "lg", className: primary })}>{isTopUp ? "Back to menu" : "My orders"}</Link>
            </CardFooter>
          )}
        </Card>
      </div>
    </div>
  );
}
