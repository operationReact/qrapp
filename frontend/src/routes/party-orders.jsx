import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, PlusIcon } from "@phosphor-icons/react";
import Navbar from "@/components/shared/Navbar";
import { useAuth } from "@/context/AuthContext";
import { myPartyOrdersOptions } from "@/query/options/party-orders";
import UserPartyOrderCard from "@/components/UserPartyOrderCard";
import { groupParties, statusOf } from "@/lib/partyOrders";
import "@/styles/orders-filter-chips.css";
import "@/styles/party-orders.css";

export const Route = createFileRoute("/party-orders")({ component: MyPartyOrdersPage });

function MyPartyOrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  useEffect(() => { if (!user?.token) navigate({ to: "/login", state: { from: "/party-orders" }, replace: true }); }, [user?.token, navigate]);
  const { data, isLoading, isError, refetch } = useQuery({ ...myPartyOrdersOptions, enabled: !!user?.token, refetchInterval: 15000 });
  const [filter, setFilter] = useState("All");
  // Open bookings first, by date: that is the party people come here for.
  const orders = groupParties(data).flatMap((group) => group.orders), isPast = (order) => statusOf(order).group === "CLOSED";
  const open = orders.filter((order) => !isPast(order)).sort((a, b) => (Date.parse(a.eventDateTime) || Infinity) - (Date.parse(b.eventDateTime) || Infinity) || 0), past = orders.filter(isPast);
  const lists = { All: [...open, ...past], Active: open, Past: past }, shown = lists[filter];
  return <div className="page-shell bb-orders-shell">
    <Navbar />
    <main className="bb-orders-page bb-party-page" data-testid="customer-party-orders">
      <div className="po-head">
        <BackLink to="/profile" search={{ view: "account" }} className="po-back" aria-label="Back to account"><ArrowLeftIcon size={20} /></BackLink>
        <div><h1>Party orders</h1><p>{isLoading ? "Loading…" : `${orders.length} ${orders.length === 1 ? "booking" : "bookings"}`}</p></div>
        <Link to="/new-party-order" className="po-new"><PlusIcon size={17} weight="bold" aria-hidden="true" />New party</Link>
      </div>
      {open.length > 0 && past.length > 0 && <div className="po-tabs" role="group" aria-label="Filter party orders">{Object.entries(lists).map(([label, list]) => <button type="button" key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}<span>{list.length}</span></button>)}</div>}
      {isError && <div className="po-empty" role="alert"><strong>{orders.length ? "Could not refresh your bookings" : "Could not load your bookings"}</strong><button type="button" onClick={() => refetch()}>Try again</button></div>}
      {isLoading ? <div className="po-list" role="status" aria-label="Loading bookings"><div className="po-ghost" /><div className="po-ghost" /></div>
        : shown.length ? <div className="po-list">{shown.map((order) => <UserPartyOrderCard key={order.id} order={order} />)}</div>
          : !isError && <div className="po-empty"><img src="/wall/feast.svg" alt="" />
            {orders.length ? <><strong>Nothing here</strong><button type="button" onClick={() => setFilter("All")}>See all bookings</button></>
              : <><strong>No parties yet</strong><p>Birthday, puja or office lunch: tell us the day and we do the cooking.</p><Link to="/new-party-order">Plan a party</Link></>}</div>}
    </main>
  </div>;
}
