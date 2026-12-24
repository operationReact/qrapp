import BackLink from "@/components/shared/BackLink";
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, CheckCircle2, ChevronDown, Clock3, Copy, Headphones, RefreshCw, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import Navbar from "../components/shared/Navbar";
import AddMoneyForm from "@/components/wallet/AddMoneyForm";
import { walletHistoryOptions, walletOverviewOptions } from "@/query/options/wallet";
import { FILTERS, describe, rupees, walletError, when } from "@/lib/wallet";
import "../styles/bro-wallet.css";

export const Route = createFileRoute("/wallet")({
  // From checkout: how much the cart is short of, and the way back.
  validateSearch: (search) => ({
    ...(Number(search.need) > 0 && Number(search.need) <= 100000 ? { need: Number(search.need) } : {}),
    ...(search.from === "cart" ? { from: "cart" } : {}),
  }),
  component: WalletPage,
});

const ICONS = { added: ArrowDownLeft, spent: ArrowUpRight, refund: Undo2, waiting: Clock3, failed: X };

function WalletPage() {
  const { need, from } = Route.useSearch(), navigate = useNavigate(), queryClient = useQueryClient();
  const [filter, setFilter] = useState("ALL"), [result, setResult] = useState(null), [refreshing, setRefreshing] = useState(false);
  const overview = useQuery(walletOverviewOptions), history = useInfiniteQuery(walletHistoryOptions(filter));
  const signedOut = [overview.error, history.error].some((error) => error?.response?.status === 401);
  useEffect(() => { if (signedOut) navigate({ to: "/login", state: { from: "/wallet" }, replace: true }); }, [signedOut, navigate]);

  const reload = () => queryClient.invalidateQueries({ queryKey: ["wallet"] });
  const refresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };
  const finished = (outcome, amount) => { setResult(outcome === "closed" ? null : { outcome, amount }); reload(); };
  const data = overview.data, rows = history.data?.pages.flatMap((page) => page.content ?? []) ?? [];
  const stats = data && [["Added", Number(data.totalCredited) - Number(data.totalRefunded || 0)], ["Spent", data.totalDebited], ["Refunded", data.totalRefunded]];

  return <div className="page-shell bw">
    <Navbar />
    <main className="bw-main">
      <header className="bw-head">
        <BackLink to={from === "cart" ? "/cart" : "/profile"} search={from === "cart" ? undefined : { view: "account" }} aria-label={from === "cart" ? "Back to cart" : "Back to account"}><ArrowLeft size={20} aria-hidden="true" /></BackLink>
        <h1>Bro Wallet</h1>
        <button type="button" aria-label="Refresh wallet" disabled={refreshing} onClick={refresh}><RefreshCw size={18} className={refreshing ? "bw-turn" : ""} aria-hidden="true" /></button>
      </header>

      <section className="bw-balance" aria-label="Wallet balance">
        <p>Balance</p>
        <strong aria-live="polite">{data ? rupees(data.balance) : overview.isError ? "Not available" : <i className="bw-wait" aria-label="Loading" />}</strong>
        {stats && <dl>{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{rupees(value)}</dd></div>)}</dl>}
      </section>
      {overview.isError && !signedOut && <p role="alert" className="bw-alert">{walletError(overview.error, "Your balance couldn't be loaded.")} <button type="button" onClick={refresh}>Try again</button></p>}

      {result?.outcome === "added" && <section className="bw-result" role="status"><CheckCircle2 size={22} aria-hidden="true" /><div><b>{rupees(result.amount)} added</b><p>It&apos;s ready to use.</p></div><Link to={from === "cart" ? "/cart" : "/"}>{from === "cart" ? "Back to cart" : "Order food"}</Link></section>}
      {result?.outcome === "waiting" && <section className="bw-result is-waiting" role="status"><Clock3 size={22} aria-hidden="true" /><div><b>Still confirming {rupees(result.amount)}</b><p>Don&apos;t pay again. We keep checking and add it by itself, or your bank returns it.</p></div></section>}

      <AddMoneyForm needed={need} onResult={finished} />

      <section className="bw-card bw-history" aria-labelledby="bw-history">
        <h2 id="bw-history">Transactions</h2>
        <div className="bw-filters" role="group" aria-label="Show">{FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
        {history.isPending ? <div className="bw-loading" role="status" aria-label="Loading transactions"><i /><i /><i /></div>
          : history.isError ? <p className="bw-note">Transactions couldn&apos;t be loaded. <button type="button" onClick={() => history.refetch()}>Try again</button></p>
            : rows.length === 0 ? <p className="bw-note">{filter === "ALL" ? "Money you add, spend or get back will show here." : filter === "REFUND" ? "No refunds. If a wallet order is cancelled, the money comes back here at once." : "Nothing here yet."}</p>
              : <ul>{rows.map((tx) => <Row key={tx.id} tx={tx} />)}</ul>}
        {history.hasNextPage && <button type="button" className="bw-more" disabled={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>{history.isFetchingNextPage ? "Loading…" : "Show older"}</button>}
      </section>

      <footer className="bw-foot">
        <Link to="/support/new" search={{ type: "SUPPORT", category: "WALLET" }} className="bw-help"><Headphones size={18} aria-hidden="true" />Get help with your wallet</Link>
        <nav aria-label="Wallet policies"><Link to="/refund-cancellation-policy">Refund policy</Link><Link to="/terms-and-conditions">Terms</Link><Link to="/privacy-policy">Privacy</Link><Link to="/grievance-redressal">Grievance</Link></nav>
        <details><summary>Company and food safety information</summary><nav><Link to="/about-us">About us</Link><Link to="/contact-us">Contact us</Link><Link to="/business-information">Business information</Link><Link to="/faqs">FAQs</Link><Link to="/food-safety">Food safety</Link><Link to="/fssai-information">FSSAI information</Link></nav></details>
      </footer>
    </main>
  </div>;
}

function Row({ tx }) {
  const { kind, title, sign } = describe(tx), Icon = ICONS[kind], reference = tx.referenceId || tx.providerOrderId;
  const copy = async () => { try { await navigator.clipboard.writeText(reference); toast.success("Reference copied"); } catch { toast.error("Couldn't copy. Press and hold the reference instead."); } };
  return <li className={`bw-tx is-${kind}`}><details>
    <summary>
      <span className="bw-icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="bw-what"><b>{title}</b><small>{when(tx.createdAt)}</small></span>
      <span className="bw-sum">{sign}{rupees(tx.amount)}</span>
      <ChevronDown size={16} className="bw-chev" aria-hidden="true" />
    </summary>
    <dl>
      {tx.locationName && <div><dt>Food court</dt><dd>{tx.locationName}</dd></div>}
      {tx.orderNumber && <div><dt>Order</dt><dd>{tx.orderNumber}</dd></div>}
      {tx.balanceAfter != null && <div><dt>Balance after</dt><dd>{rupees(tx.balanceAfter)}</dd></div>}
      {kind === "waiting" && <div><dt>Status</dt><dd>We&apos;re checking with the payment company</dd></div>}
      {reference && <div><dt>Reference</dt><dd><button type="button" onClick={copy}><span>{reference}</span><Copy size={14} aria-label="Copy" /></button></dd></div>}
    </dl>
  </details></li>;
}
Row.propTypes = { tx: PropTypes.object.isRequired };
