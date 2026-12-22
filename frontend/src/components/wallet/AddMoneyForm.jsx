import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { walletCreateOrder, walletCreatePhonePeOrder, walletVerifyPayment } from "@/services/wallet-service";
import { walletTopUpConfigOptions } from "@/query/options/wallet";
import { paymentConfigOptions } from "@/query/options/orders";
import { useLocation } from "@/context/LocationContext";
import { canUsePhonePe, openPhonePe } from "@/lib/phonePe";
import { cn } from "@/lib/utils";
import CoinShower from "@/components/wallet/CoinShower";
import { LockKeyhole } from "lucide-react";

const QUICK_AMOUNTS = [100, 250, 500, 1000, 2000];
const FALLBACK_MIN_TOP_UP_AMOUNT = 100;

function getApiErrorMessage(error, fallback) {
  const responseData = error?.response?.data;
  if (typeof responseData === "string" && responseData.trim()) return responseData;
  if (responseData?.message) return responseData.message;
  if (responseData?.errors?.length) {
    return responseData.errors
      .map((item) => item.defaultMessage || item.message)
      .filter(Boolean)
      .join(", ");
  }
  return error?.message || fallback;
}

function useToast() {
  const [message, setMessage] = useState(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 3200);
    return () => clearTimeout(t);
  }, [message]);
  return {
    message,
    show: useCallback((value) => setMessage(value), []),
  };
}

function loadRazorpayScript(
  src = "https://checkout.razorpay.com/v1/checkout.js",
) {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve(true);
    script.onerror = () => reject(new Error("Razorpay SDK failed to load"));
    document.body.appendChild(script);
  });
}

export default function AddMoneyForm({ className, onSuccess, onError }) {
  const [amount, setAmount] = useState("500");
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [coinBurst, setCoinBurst] = useState(null);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: topUpConfig } = useQuery(walletTopUpConfigOptions);
  const { activeLocationId } = useLocation();
  const { data: paymentConfig } = useQuery(paymentConfigOptions(activeLocationId));
  const phonepeEnabled = Boolean(activeLocationId) && paymentConfig?.phonepeEnabled === true && canUsePhonePe();
  const [gateway, setGateway] = useState("RAZORPAY");
  // Without a location (or while it loads) top-ups work as before; otherwise its switches apply.
  const razorpayEnabled = !activeLocationId || paymentConfig?.razorpayEnabled !== false;
  const gateways = [razorpayEnabled && ["RAZORPAY", "Razorpay"], phonepeEnabled && ["PHONEPE", "PhonePe"]].filter(Boolean);
  const selectedGateway = (gateways.find(([value]) => value === gateway) ?? gateways[0])?.[0] ?? "";
  const minTopUpAmount = Number(topUpConfig?.minAmount ?? FALLBACK_MIN_TOP_UP_AMOUNT);

  const createOrder = useMutation({
    mutationFn: walletCreateOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
    },
  });

  const verifyPayment = useMutation({
    mutationFn: walletVerifyPayment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
    },
  });

  async function handleAddMoney() {
    const amountRupees = Number(amount);
    if (
      !Number.isFinite(amountRupees) ||
      !Number.isInteger(amountRupees) ||
      amountRupees < minTopUpAmount
    ) {
      const message = `Enter a whole amount of at least ₹${minTopUpAmount}`;
      setError(message);
      toast.show(message);
      return;
    }

    setAdding(true);
    setError("");
    try {
      if (selectedGateway === "PHONEPE") {
        openPhonePe(await walletCreatePhonePeOrder({ amount: amountRupees, locationId: activeLocationId }), { kind: "TOPUP" });
        return;
      }
      const order = await createOrder.mutateAsync({ amount: amountRupees, locationId: activeLocationId || undefined });
      const orderId = order.razorpayOrderId;

      if (!orderId) {
        throw new Error("Missing wallet order id from server");
      }

      if (!order.keyId) {
        throw new Error("Missing Razorpay key from server");
      }

      await loadRazorpayScript();

      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: orderId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "Bro & Bro",
        description: "Add money to wallet",
        handler: async (paymentResponse) => {
          try {
            await verifyPayment.mutateAsync({
              razorpayOrderId: paymentResponse.razorpay_order_id,
              razorpayPaymentId: paymentResponse.razorpay_payment_id,
              razorpaySignature: paymentResponse.razorpay_signature,
            });
            await onSuccess?.();
            setCoinBurst(Date.now());
            toast.show("Wallet credited successfully");
          } catch (verifyError) {
            console.error("wallet verify failed", verifyError);
            const message =
              typeof verifyError?.response?.data === "string"
                ? verifyError.response.data
                : verifyError?.message || "Payment verification failed";
            setError(message);
            onError(message);
            toast.show(message);
          }
        },
      });

      rzp.on("payment.failed", (paymentError) => {
        console.error("wallet payment failed", paymentError);
        const message =
          paymentError?.error?.description ||
          "Payment failed. Please try again.";
        setError(message);
        toast.show(message);
      });

      rzp.open();
    } catch (err) {
      console.error("wallet top-up failed", err);
      const message = getApiErrorMessage(err, "Unable to add money right now.");
      setError(message);
      toast.show(message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <div
        className={cn("relative overflow-hidden rounded-lg border bg-white p-5", className)}
      >
        {coinBurst && (
          <CoinShower key={coinBurst} onDone={() => setCoinBurst(null)} />
        )}

        <div className="bb-wallet-topup-heading">
          <h2>Add money</h2>
          <p>Top up securely and pay at checkout.</p>
        </div>
        <label htmlFor="bb-wallet-topup-amount" className="sr-only">Amount in rupees</label>
        <div className="bb-wallet-input-wrap">
          <span aria-hidden="true">₹</span>
          <input id="bb-wallet-topup-amount" type="number" min={minTopUpAmount} step="1" inputMode="numeric" value={amount}
            onChange={event=>{setAmount(event.target.value);setError(null);}} placeholder="Enter amount"/>
        </div>
        <div className="bb-wallet-quick" role="group" aria-label="Quick top-up amounts">
          {QUICK_AMOUNTS.map(value=><button key={value} type="button" aria-pressed={Number(amount)===value} disabled={adding || value<minTopUpAmount}
            onClick={()=>{setAmount(String(value));setError(null);}}>₹{value}</button>)}
        </div>
        {gateways.length > 1 && <div className="bb-wallet-quick bb-wallet-gateway" role="group" aria-label="Pay with">
          {gateways.map(([value, label]) => <button key={value} type="button" aria-pressed={selectedGateway === value} disabled={adding}
            onClick={() => setGateway(value)}>{label}</button>)}
        </div>}
        <button type="button" onClick={handleAddMoney} disabled={adding || !selectedGateway} className="bb-wallet-add-button">
          {adding ? "Processing…" : Number(amount)>0 && Number.isFinite(Number(amount)) ? "Add "+Number(amount).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0})+" to wallet" : "Add money"}
        </button>
        {!selectedGateway ? <p role="status" className="bb-wallet-payment-trust">Adding money is not available at this location right now.</p>
          : <div className="bb-wallet-payment-trust"><LockKeyhole size={13} aria-hidden="true"/><span>Payments secured by</span>{selectedGateway === "PHONEPE" ? <strong>PhonePe</strong> : <img src="/razorpay-icon.svg" alt="Razorpay"/>}</div>}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
      </div>

      {toast.message && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toast.message}
        </div>
      )}
    </>
  );
}
