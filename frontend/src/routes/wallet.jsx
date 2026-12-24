import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { walletOverviewOptions, walletTransactionsOptions } from "@/query/options/wallet";
import Navbar from "../components/shared/Navbar";
import { ArrowLeft, Wallet, ShieldCheck, ReceiptText, RefreshCw, Headphones } from "lucide-react";
import { Check, Copy } from "@boxicons/react";
import { Button } from "@/components/ui/button";
import "../styles/bro-wallet.css";
import AddMoneyForm from "@/components/wallet/AddMoneyForm";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
});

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

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "CREDIT", label: "Credits" },
  { key: "DEBIT", label: "Debits" },
  { key: "PENDING", label: "Pending" },
];

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const compactCurrencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatCurrencyFromPaise(value, compact = false) {
  // Wallet stores rupees directly – no /100 conversion needed
  const amount = Number(value || 0);
  return compact
    ? compactCurrencyFormatter.format(amount)
    : currencyFormatter.format(amount);
}

function formatTransactionTitle(tx) {
  if (tx.description) return tx.description;
  if (tx.type === "CREDIT") return "Wallet top-up";
  if (tx.orderId) return `Order #${tx.orderId} payment`;
  return "Wallet payment";
}

export default function WalletPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [transactions, setTransactions] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState(null);

  const { data: overview, isLoading: loadingOverview, error: overviewError } = useQuery(walletOverviewOptions);
  const { data: transactionPage, isLoading: loadingTx, isFetching: txFetching, error: txError, isPlaceholderData } = useQuery({
    ...walletTransactionsOptions({ page, size: 10 }),
    placeholderData: keepPreviousData,
  });

  const refreshing = txFetching && page === 0;
  const loadingMore = txFetching && page > 0;

  useEffect(() => {
    if (!transactionPage || isPlaceholderData) return;
    const content = Array.isArray(transactionPage?.content) ? transactionPage.content : [];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTransactions((current) => page === 0 ? content : [...new Map([...current, ...content].map(tx => [tx.id, tx])).values()]);
    setHasMore(Boolean(transactionPage && !transactionPage.last && content.length > 0));
  }, [transactionPage, page, isPlaceholderData]);

  useEffect(() => {
    const err = overviewError || txError;
    if (err) {
      const status = err?.response?.status;
      if (status === 401) {
        setUser?.(null);
        navigate("/login", { state: { from: "/wallet" } });
        return;
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(
        typeof err?.response?.data === "string"
          ? err.response.data
          : "Failed to load wallet details.",
      );
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(null);
    }
  }, [overviewError, txError, navigate, setUser]);

  const handleRefresh = async () => {
    setPage(0);
    setError(null);
    await queryClient.invalidateQueries({ queryKey: ['wallet'] });
    toast.show("Wallet refreshed");
  };

  const handleLoadMore = () => {
    if (!hasMore || txFetching) return;
    setPage((p) => p + 1);
  };

  const filteredTransactions = useMemo(() => {
    if (filter === "ALL") return transactions;
    if (filter === "PENDING")
      return transactions.filter((tx) => tx.status === "PENDING");
    return transactions.filter((tx) => tx.type === filter);
  }, [filter, transactions]);

  const balance = Number(overview?.balance ?? 0);
  const totalCredited = Number(overview?.totalCredited ?? 0);
  const totalDebited = Number(overview?.totalDebited ?? 0);
  const pendingAmount = Number(overview?.pendingAmount ?? 0);

  return (
    <div className="page-shell bb-wallet-page">
      <Navbar />
      <main className="bb-wallet-main">
        <header className="bb-wallet-heading">
          <Link to="/profile" aria-label="Back to account" className="bb-wallet-back"><ArrowLeft size={20} aria-hidden="true"/></Link>
          <h1>Bro Wallet</h1>
          <ShieldCheck size={21} className="bb-wallet-heading-shield" aria-hidden="true"/>
        </header>
        <section className="bb-wallet-balance" aria-label="Wallet balance and summary">
          <div className="bb-wallet-balance-top">
            <div>
              <p>Available balance</p>
              <strong className="bb-wallet-amount">{loadingOverview ? "Loading…" : overview ? formatCurrencyFromPaise(balance) : "—"}</strong>
              <span>Your everyday food wallet</span>
            </div>
            <div className="bb-wallet-emblem" aria-hidden="true"><Wallet size={36} strokeWidth={1.5}/></div>
          </div>
          <dl className="bb-wallet-summary">
            {[["Total added",totalCredited],["Total spent",totalDebited],["Pending",pendingAmount]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{loadingOverview || !overview ? "—" : formatCurrencyFromPaise(value)}</dd></div>)}
          </dl>
          {overview?.lastTransactionAt && <p className="bb-wallet-last">Last activity · {formatDate(overview.lastTransactionAt)}</p>}
        </section>
        {error && <div role="alert" className="bb-wallet-error">{error}</div>}
        {!loadingOverview && !overview && !error && <p role="status" className="bb-wallet-error">Wallet balance is currently unavailable.</p>}
        <AddMoneyForm className="bb-wallet-topup" onSuccess={() => { setPage(0); return queryClient.invalidateQueries({ queryKey: ['wallet'] }); }} />
        <section className="bb-wallet-history" aria-labelledby="bb-wallet-transactions">
          <div className="bb-wallet-history-heading">
            <div><h2 id="bb-wallet-transactions">Transactions</h2><p>{overview ? Number(overview.successfulCreditsCount ?? 0)+Number(overview.successfulDebitsCount ?? 0) : "—"} successful transactions</p></div>
            <button type="button" className="bb-wallet-refresh" aria-label="Refresh wallet" onClick={handleRefresh} disabled={refreshing}><RefreshCw size={18} className={refreshing?"animate-spin":""} aria-hidden="true"/></button>
          </div>
          <div className="bb-wallet-filters" role="group" aria-label="Filter transactions">
            {FILTERS.map(item=><button type="button" key={item.key} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}>{item.label}</button>)}
          </div>
          {loadingTx ? (
            <div className="bb-wallet-empty" role="status">Loading wallet activity…</div>
          ) : txError ? (
            <div className="bb-wallet-empty" role="status"><strong>Unable to load transactions</strong><p>Use refresh to try again.</p></div>
          ) : filteredTransactions.length === 0 ? (
            <div className="bb-wallet-empty">
              <div className="bb-wallet-empty-icon"><ReceiptText size={24} strokeWidth={1.6} aria-hidden="true"/></div>
              <strong>{filter==="ALL" ? "No transactions yet" : "No matching transactions"}</strong>
              <p>{filter==="ALL" ? "Your top-ups and wallet payments will appear here." : hasMore ? "Load more to check earlier activity." : "Try another filter to see your wallet activity."}</p>
            </div>
            ) : (
              <div className="bb-wallet-transaction-list">
                {filteredTransactions.map((tx) => {
                  const isCredit = tx.type === "CREDIT";
                  const statusClass =
                    tx.status === "SUCCESS"
                      ? "bg-green-100 text-green-700"
                      : tx.status === "PENDING"
                        ? "bg-yellow-100 text-yellow-700"
                        : "bg-red-100 text-red-700";
                  return (
                    <article
                      key={tx.id}
                      style={{
                        viewTransitionName: `txn-${tx.id}`,
                      }}
                      className="border-b last:border-b-0 space-y-3 py-2"
                    >
                      <div className="flex gap-4 items-start justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-col gap-1">
                            <h3 className="text-sm capitalize font-semibold sm:text-base">
                              {formatTransactionTitle(tx)}
                            </h3>
                            <div className="space-x-1">
                              <Badge className={statusClass}>{tx.status}</Badge>
                              {tx.orderId && (
                                <Badge className="bg-gray-100 text-gray-700 font-medium">
                                  Order #{tx.orderId}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-lg font-bold ${isCredit ? "text-green-600" : "text-red-500"}`}
                          >
                            {isCredit ? "+" : "-"}
                            {formatCurrencyFromPaise(tx.amount)}
                          </div>
                          {typeof tx.balanceAfter === "number" && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              Balance after:{" "}
                              {formatCurrencyFromPaise(tx.balanceAfter)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 space-x-2 text-xs text-muted-foreground sm:text-sm">
                        <span>
                          {tx.createdAt
                            ? formatDate(tx.createdAt)
                            : "Timestamp unavailable"}
                        </span>
                        <span>•</span>
                        {(tx.referenceId || tx.providerOrderId) && (
                          <Badge
                            variant="outline"
                            className="font-medium! text-muted-foreground hover:text-secondary-foreground text-xs!"
                            render={
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(
                                    tx.referenceId || tx.providerOrderId,
                                  );
                                  toast.show("Transaction Id copied");
                                }}
                                className="group/copy-btn"
                              >
                                <span className="size-3 [&>svg]:size-3! grid grid-cols-1 grid-rows-1">
                                  <Copy
                                    pack="filled"
                                    className="group-active/copy-btn:opacity-0 group-active/copy-btn:scale-75 group-active/copy-btn:blur-[2px] transition-[opacity_300ms,scale_100ms,filter_500ms] ease-out"
                                  />{" "}
                                  <Check className="opacity-0 blur-[2px] text-accent-400 group-active/copy-btn:opacity-100 scale-75 group-active/copy-btn:scale-100 group-active/copy-btn:blur-[0px] transition-[opacity_300ms,scale_200ms,filter_500ms] ease-out" />
                                </span>
                                Copy Reference{" "}
                                <span className="sr-only">
                                  {tx.referenceId || tx.providerOrderId}
                                </span>
                              </button>
                            }
                          />
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {hasMore && (
              <div className="mt-5 text-center">
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="text-sm! font-medium! rounded-lg"
                >
                  {loadingMore ? "Loading more..." : "Load more"}
                </Button>
              </div>
            )}
          </section>
          <footer className="bb-wallet-footer" aria-label="Wallet help and legal information">
            <div className="bb-wallet-help"><Headphones size={18} aria-hidden="true"/><span>Need wallet assistance?</span><Link to="/support/new" search={{ type: "SUPPORT", category: "WALLET" }}>Get help</Link></div>
            <nav aria-label="Wallet policies"><Link to="/privacy-policy">Privacy</Link><Link to="/terms-and-conditions">Terms</Link><Link to="/refund-cancellation-policy">Refund policy</Link><Link to="/grievance-redressal">Grievance</Link></nav>
            <details><summary>Company and food safety information</summary><nav><Link to="/about-us">About us</Link><Link to="/contact-us">Contact us</Link><Link to="/business-information">Business information</Link><Link to="/faqs">FAQs</Link><Link to="/food-safety">Food safety</Link><Link to="/fssai-information">FSSAI information</Link></nav></details>
          </footer>
      </main>

      {toast.message && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toast.message}
        </div>
      )}
    </div>
  );
}
