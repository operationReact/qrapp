import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { walletCreateOrder, walletCreatePhonePeOrder, walletGetTopUp, walletVerifyPayment } from "@/services/wallet-service";
import { walletTopUpConfigOptions } from "@/query/options/wallet";
import { paymentConfigOptions } from "@/query/options/orders";
import { useLocation } from "@/context/LocationContext";
import { canUsePhonePe, openPhonePe } from "@/lib/phonePe";
import { QUICK_AMOUNTS, rupees, suggestedAmount, topUpProblem, walletError } from "@/lib/wallet";

const DEFAULT_MINIMUM = 100, CHECKS = 15;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) { resolve(); return; }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error("The payment page couldn't open. Check your connection and try again.")); };
    document.body.appendChild(script);
  });
}

/**
 * Adds money through Razorpay or PhonePe. The wallet only changes when the server has seen the money:
 * `onResult` gets "added", "waiting" (still being confirmed) or "closed" (nothing was paid).
 */
export default function AddMoneyForm({ needed, onResult }) {
  const { activeLocation, activeLocationId } = useLocation();
  const { data: topUpConfig } = useQuery(walletTopUpConfigOptions);
  const { data: paymentConfig } = useQuery(paymentConfigOptions(activeLocationId));
  const minimum = Number(topUpConfig?.minAmount ?? DEFAULT_MINIMUM);
  const [typed, setTyped] = useState(null), [gateway, setGateway] = useState("RAZORPAY"), [stage, setStage] = useState("idle"), [error, setError] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const amount = typed ?? String(suggestedAmount(needed, minimum)), busy = stage !== "idle";
  // Without a food court top-ups work as usual; otherwise its own switches apply.
  const gateways = [(!activeLocationId || paymentConfig?.razorpayEnabled !== false) && ["RAZORPAY", "Razorpay"],
    Boolean(activeLocationId) && paymentConfig?.phonepeEnabled === true && canUsePhonePe() && ["PHONEPE", "PhonePe"]].filter(Boolean);
  const chosen = (gateways.find(([value]) => value === gateway) ?? gateways[0])?.[0];
  const choose = (value) => { setTyped(value); setError(null); };

  async function confirm(orderId, response) {
    setStage("confirming");
    let status = null;
    for (let attempt = 0; attempt < CHECKS && alive.current; attempt++) {
      try {
        const answer = attempt === 0
          ? await walletVerifyPayment({ razorpayOrderId: response.razorpay_order_id, razorpayPaymentId: response.razorpay_payment_id, razorpaySignature: response.razorpay_signature })
          : await walletGetTopUp(orderId);
        status = answer?.status;
      } catch (problem) {
        if (problem?.response?.status === 400) { setError(walletError(problem, "This payment couldn't be verified.")); setStage("idle"); onResult("closed"); return; }
        // A lost connection says nothing about the payment; keep asking.
      }
      if (status === "SUCCESS") break;
      await wait(3000);
    }
    if (!alive.current) return;
    setStage("idle");
    onResult(status === "SUCCESS" ? "added" : "waiting", Number(amount));
  }

  async function add(event) {
    event.preventDefault();
    const problem = topUpProblem(amount, minimum);
    if (problem) { setError(problem); return; }
    setStage("opening"); setError(null);
    try {
      if (chosen === "PHONEPE") { openPhonePe(await walletCreatePhonePeOrder({ amount: Number(amount), locationId: activeLocationId }), { kind: "TOPUP" }); return; }
      const [order] = await Promise.all([walletCreateOrder({ amount: Number(amount), locationId: activeLocationId || undefined }), loadRazorpay()]);
      let paid = false, lastFailure = null;
      const checkout = new window.Razorpay({
        key: order.keyId, order_id: order.razorpayOrderId, amount: order.amount, currency: order.currency || "INR",
        name: "Bro & Bro", description: "Add money to wallet", theme: { color: "#c1122f" },
        handler: (response) => { paid = true; confirm(order.razorpayOrderId, response); },
        modal: { ondismiss: () => { if (paid) return; setStage("idle"); if (lastFailure) setError(lastFailure); onResult("closed"); } },
      });
      // Razorpay lets the customer try again in its own window, so this is shown only if they give up.
      checkout.on("payment.failed", (failure) => { lastFailure = `${failure?.error?.description || "The payment didn't go through."} If money left your account, your bank will return it.`; });
      checkout.open();
    } catch (problem) {
      setError(walletError(problem, "We couldn't start the payment. Please try again."));
      setStage("idle");
    }
  }

  if (paymentConfig?.walletEnabled === false) return <section className="bw-card"><h2>Add money</h2><p className="bw-note">The wallet isn&apos;t in use at {activeLocation?.name || "this food court"}. Your balance is safe and works at your other food courts.</p></section>;
  if (!gateways.length) return <section className="bw-card"><h2>Add money</h2><p className="bw-note">Adding money isn&apos;t available at {activeLocation?.name || "this food court"} right now.</p></section>;

  return <form className="bw-card bw-add" onSubmit={add} noValidate>
    <h2><label htmlFor="bw-amount">Add money</label></h2>
    <div className={`bw-amount ${error ? "is-bad" : ""}`}>
      <span aria-hidden="true">₹</span>
      <input id="bw-amount" type="text" inputMode="numeric" autoComplete="off" enterKeyHint="done" maxLength={6} value={amount} disabled={busy}
        aria-invalid={error ? true : undefined} aria-describedby={error ? "bw-problem" : undefined} onChange={(event) => choose(event.target.value.replace(/\D/g, ""))} />
    </div>
    <div className="bw-quick" role="group" aria-label="Quick amounts">
      {QUICK_AMOUNTS.map((value) => <button key={value} type="button" aria-pressed={Number(amount) === value} disabled={busy || value < minimum} onClick={() => choose(String(value))}>{rupees(value)}</button>)}
    </div>
    {gateways.length > 1 && <div className="bw-quick bw-gateways" role="group" aria-label="Pay with">
      {gateways.map(([value, label]) => <button key={value} type="button" aria-pressed={chosen === value} disabled={busy} onClick={() => setGateway(value)}>{label}</button>)}
    </div>}
    {error && <p id="bw-problem" className="bw-problem" role="alert">{error}</p>}
    <button type="submit" className="bw-go" disabled={busy}>{stage === "confirming" ? "Confirming your payment…" : stage === "opening" ? "Opening payment…" : Number(amount) > 0 ? `Add ${rupees(amount)}` : "Add money"}</button>
    <p className="bw-trust"><LockKeyhole size={13} aria-hidden="true" />Secured by {chosen === "PHONEPE" ? <b>PhonePe</b> : <img src="/razorpay-icon.svg" alt="Razorpay" />}</p>
  </form>;
}
AddMoneyForm.propTypes = { needed: PropTypes.number, onResult: PropTypes.func.isRequired };
