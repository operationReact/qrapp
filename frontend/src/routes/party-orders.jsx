import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, PlusIcon } from "@phosphor-icons/react";
import Navbar from "@/components/shared/Navbar";
import { useAuth } from "@/context/AuthContext";
import { myPartyOrdersOptions } from "@/query/options/party-orders";
import UserPartyOrderCard from "@/components/UserPartyOrderCard";
import { EventScene } from "@/components/party/Celebration";
import { statusOf } from "@/lib/partyOrders";

export const Route = createFileRoute("/party-orders")({ component: MyPartyOrdersPage });

const time = (order) => Date.parse(order.eventDateTime) || Infinity;

function MyPartyOrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  useEffect(() => { if (!user?.token) navigate({ to: "/login", state: { from: "/party-orders" }, replace: true }); }, [user?.token, navigate]);
  const { data, isLoading, isError, refetch } = useQuery({ ...myPartyOrdersOptions, enabled: !!user?.token, refetchInterval: 15000 });
  const orders = (Array.isArray(data) ? data : []).filter(Boolean), isPast = (order) => statusOf(order).group === "CLOSED";
  // The next party first, then the memories, and the called-off ones last.
  const coming = orders.filter((order) => !isPast(order)).sort((a, b) => time(a) - time(b) || 0);
  const past = orders.filter(isPast).sort((a, b) => (b.status === "COMPLETED") - (a.status === "COMPLETED") || Number(b.id) - Number(a.id));
  return <div className="page-shell bb-orders-shell">
    <Navbar />
    <main className="cl-page cl-list-page" data-testid="customer-party-orders">
      <BackLink to="/profile" search={{ view: "account" }} className="cl-back" aria-label="Back to account"><ArrowLeftIcon size={20} aria-hidden="true" />Back</BackLink>
      <div className="cl-top"><h1 className="cl-display">Your<br />celebrations</h1><Link to="/new-party-order" className="cl-new"><PlusIcon size={18} weight="bold" aria-hidden="true" />New party</Link></div>
      {isError && <p role="alert">{orders.length ? "Your parties could not be refreshed. " : "Your parties didn’t load. "}<button type="button" className="cl-retry" onClick={() => refetch()}>Try again</button></p>}
      {isLoading ? <div className="cl-list" role="status" aria-label="Loading your parties"><div className="cl-ghost" /></div>
        : orders.length ? <>
          {coming.length > 0 && <div className="cl-list">{coming.map((order) => <UserPartyOrderCard key={order.id} order={order} />)}</div>}
          {past.length > 0 && <div className="cl-list"><h2 className="cl-display">Parties past</h2>{past.map((order) => <UserPartyOrderCard key={order.id} order={order} />)}</div>}</>
          : !isError && <div className="cl-empty" data-event="birthday"><div><EventScene scene="birthday" /></div><strong className="cl-display">What’s next to celebrate?</strong><p>Birthday, puja or office lunch. Tell us the day and we do the cooking.</p><Link to="/new-party-order">Plan a party</Link></div>}
    </main>
  </div>;
}
