import { createFileRoute, Navigate } from "@tanstack/react-router";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { GiftIcon, PackageIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { ProductThumb } from "@/components/mrp/ProductPhoto";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { useItemPricing } from "@/hooks/useItemPricing";
import { exact } from "@/lib/mrpGst";
import { useAuth } from "@/context/AuthContext";
import { hasRole, ROLE } from "@/lib/roles";
import { earnedOf, extraIncomeOptions } from "@/services/extra-income-service";
import "@/styles/expense-khata.css";
import "@/styles/extra-income.css";

export const Route = createFileRoute("/admin/extra-income")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER]}><ExtraIncomePage /></RoleGuard> });
const TO_OURS = <Navigate to="/admin/exclusive-menu" replace />, TO_DASHBOARD = <Navigate to="/admin" replace />; // One element, so that it moves once.

function ExtraIncomePage() {
  const { activeLocationId } = useActiveLocation(), { user } = useAuth(), pricing = useItemPricing(activeLocationId);
  if (hasRole(user, ROLE.SUPER_ADMIN)) return TO_OURS; // A super admin manages the menu that an operator reads here.
  if (!activeLocationId) return <p className="p-6">Choose your food court first.</p>;
  if (pricing.isSuccess && !pricing.operatorView) return TO_DASHBOARD;
  return <ExtraIncome key={activeLocationId} locationId={activeLocationId} />;
}
const day = value => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function ExtraIncome({ locationId }) {
  const saved = useQuery(extraIncomeOptions(locationId)), products = saved.data?.products || [], sold = products.reduce((sum, product) => sum + Number(product.sold), 0);
  return <main className="kh ex">
    <section className="ex-hero"><div><h2>You earned</h2><strong>{saved.data ? exact(earnedOf(saved.data)) : "—"}</strong><p>{sold ? `This month, from ${sold} sold` : "This month"}</p></div><GiftIcon weight="duotone" aria-hidden="true" /></section>
    <p className="ex-how">Bro &amp; Bro buys, stocks and sells these products. You spend nothing on them, and a part of the profit is yours. It comes with your regular payment.</p>
    {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
    {saved.isError && <p className="kh-empty" role="alert"><b>This couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
    {saved.isSuccess && !products.length && <p className="kh-empty"><PackageIcon weight="duotone" aria-hidden="true" /><b>No products yet</b>When Bro &amp; Bro adds a product here, you see your share before customers can buy it.</p>}
    {products.length > 0 && <ul className="ex-list">{products.map(product => { const amount = product.amount == null ? null : Number(product.amount), before = product.before == null ? null : Number(product.before); return <li key={product.id}>
      <ProductThumb product={product} />
      <div><b>{product.name}</b><small>{[product.brand, product.pack, exact(product.price)].filter(Boolean).join(", ")}</small></div>
      <p className="ex-get">{amount == null ? <small>Not decided yet</small> : <><strong>{exact(amount)}</strong><small>for each one</small></>}</p>
      <p className="ex-why">{amount == null ? "Bro & Bro hasn't set your share of this product." : `${Number(product.sharePercent)}% of the ${exact(Math.max(0, Number(product.profit)))} profit.`}{Number(product.sold) > 0 && ` ${exact(product.earned)} from ${product.sold} sold this month.`}</p>
      {before != null && amount != null && before !== amount && <p className="ex-new" data-up={amount > before || undefined}>Changed on {day(product.changedAt)}. It was {exact(before)}.</p>}
    </li>; })}</ul>}
    {products.length > 0 && <p className="kh-note">Profit is the price without GST, less what the product cost Bro &amp; Bro. Bro &amp; Bro decides each share and can change it at any time. A sale always pays the share shown when it was sold.</p>}
  </main>;
}
ExtraIncome.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired };
