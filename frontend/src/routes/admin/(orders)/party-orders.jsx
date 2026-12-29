import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import PartyOrderCard from "@/components/admin/PartyOrderCard";
import MyParties from "@/components/admin/party/MyParties";
import { useAuth } from "@/context/AuthContext";
import { useOperatorView } from "@/hooks/useOperatorView";
import { bidsOf } from "@/lib/partyBids";
import { hasRole, ROLE } from "@/lib/roles";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { partyBidsOptions, partyOrdersOptions } from "@/query/options/party-orders";
import { atLocation, groupParties, matchesParty, partyMoney, rupees } from "@/lib/partyOrders";
import "@/styles/party-orders.css";

export const Route = createFileRoute("/admin/(orders)/party-orders")({ component: PartyOrders });
/** An operator gets only the parties that Bro & Bro asked them about. */
function PartyOrders() {
  const operatorView = useOperatorView(), { activeLocationId } = useActiveLocation();
  return operatorView ? <MyParties key={activeLocationId} locationId={activeLocationId} /> : <PartyOrdersPage />;
}

/** Party bookings in the order the work happens: price them, check payments, cook, collect. */
function PartyOrdersPage() {
  const { data, isLoading, isError, refetch } = useQuery({ ...partyOrdersOptions, refetchInterval: 30000 });
  const { user } = useAuth(), bids = useQuery({ ...partyBidsOptions, refetchInterval: 30000, enabled: hasRole(user, ROLE.SUPER_ADMIN) || Boolean(user?.isSuperUser) });
  const { activeLocation, activeLocationId, availableLocations, isAllLocations } = useActiveLocation();
  const [words, setWords] = useState(""), [picked, setPicked] = useState(null), [everywhere, setEverywhere] = useState(false);
  const all = Array.isArray(data) ? data.filter(Boolean) : [], here = isAllLocations || everywhere ? all : atLocation(all, activeLocationId), elsewhere = all.length - here.length;
  const money = partyMoney(here), searching = Boolean(words.trim()), groups = groupParties(here.filter((order) => matchesParty(order, words))).filter((group) => group.key !== "PAID" || group.orders.length);
  const placeName = (id) => { const place = (availableLocations || []).find((one) => String(one.id) === String(id)); return place?.name || place?.title; };
  // Open on the first list with work in it.
  const current = groups.find((group) => group.key === picked) || groups.find((group) => group.orders.length) || groups[0];
  const shown = searching && !picked ? groups.flatMap((group) => group.orders) : current.orders;
  return <main className="pq cl-page" data-testid="admin-party-orders">
    <h1 className="sr-only">Party Orders</h1>
    <dl className="pq-money">
      <div><dt>Booked parties</dt><dd>{isLoading ? "—" : rupees(money.worth, 0)}</dd></div>
      <div data-due><dt>Still to collect</dt><dd>{isLoading ? "—" : rupees(money.due, 0)}</dd></div>
      <i aria-hidden="true" />
    </dl>
    <div className="pq-find"><MagnifyingGlassIcon size={19} aria-hidden="true" />
      <input type="text" inputMode="search" value={words} onChange={(event) => { setWords(event.target.value); setPicked(null); }} placeholder="Name, phone, dish or booking number" aria-label="Search party orders" />
      {words && <button type="button" aria-label="Clear search" onClick={() => setWords("")}><XIcon size={18} aria-hidden="true" /></button>}</div>
    <div className="pq-groups" role="group" aria-label="Party orders to show">{groups.map((group) => <button key={group.key} type="button" aria-pressed={searching && !picked ? false : current.key === group.key} data-now={(["PRICE", "PAID"].includes(group.key) && group.orders.length > 0) || undefined} onClick={() => setPicked(group.key)}><b>{group.orders.length}</b><span>{group.label}</span></button>)}</div>
    {!isLoading && !isAllLocations && (elsewhere > 0 || everywhere) && <p className="pq-else">{everywhere ? "Showing every location." : `${elsewhere} more at other locations.`}<button type="button" onClick={() => setEverywhere(!everywhere)}>{everywhere ? `Only ${activeLocation?.name || "this location"}` : "Show all"}</button></p>}
    {isError && <div className="pq-none" role="alert">Could not load the party orders.<button type="button" onClick={() => refetch()}>Try again</button></div>}
    {isLoading ? <div className="pq-list" role="status" aria-label="Loading party orders"><div className="cl-ghost" /><div className="cl-ghost" /><div className="cl-ghost" /></div>
      : shown.length ? <div className="pq-list">{shown.map((order) => <PartyOrderCard key={order.id} order={order} bids={bids.data ? bidsOf(bids.data, order) : undefined} place={isAllLocations || everywhere ? (order.locationId == null ? "no location" : placeName(order.locationId)) : undefined} />)}</div>
        : !isError && <div className="pq-none">{searching ? <>No booking matches “{words.trim()}”<button type="button" onClick={() => { setWords(""); setPicked(null); }}>Clear search</button></> : here.length ? current.empty : "Party bookings will show up here."}</div>}
  </main>;
}
