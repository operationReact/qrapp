import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import PartyOrderCard from "@/components/admin/PartyOrderCard";
import { partyOrdersOptions } from "@/query/options/party-orders";
import { groupParties, matchesParty, partyMoney, rupees } from "@/lib/partyOrders";
import "@/styles/party-orders.css";

export const Route = createFileRoute("/admin/(orders)/party-orders")({ component: PartyOrdersPage });

/** Party bookings in the order the work happens: price them, wait, cook, collect. */
function PartyOrdersPage() {
  const { data, isLoading, isError, refetch } = useQuery({ ...partyOrdersOptions, refetchInterval: 30000 });
  const [words, setWords] = useState(""), [picked, setPicked] = useState(null);
  const orders = Array.isArray(data) ? data : [], money = partyMoney(orders), searching = Boolean(words.trim());
  const groups = groupParties(orders.filter((order) => matchesParty(order, words)));
  // Open on the first list with work in it.
  const current = groups.find((group) => group.key === picked) || groups.find((group) => group.orders.length) || groups[0];
  const shown = searching && !picked ? groups.flatMap((group) => group.orders) : current.orders;
  return <main className="pq" data-testid="admin-party-orders">
    <h1 className="sr-only">Party Orders</h1>
    <dl className="pq-money">
      <div><dt>Booked parties</dt><dd>{isLoading ? "—" : rupees(money.worth, 0)}</dd></div>
      <div data-due><dt>Still to collect</dt><dd>{isLoading ? "—" : rupees(money.due, 0)}</dd></div>
      <p>{money.count === 0 ? "No party is confirmed yet" : `${money.count} ${money.count === 1 ? "party" : "parties"} confirmed or delivered`}</p>
    </dl>
    <div className="pq-find"><MagnifyingGlassIcon size={19} aria-hidden="true" />
      <input type="text" inputMode="search" value={words} onChange={(event) => { setWords(event.target.value); setPicked(null); }} placeholder="Name, phone, dish or booking number" aria-label="Search party orders" />
      {words && <button type="button" aria-label="Clear search" onClick={() => setWords("")}><XIcon size={18} aria-hidden="true" /></button>}</div>
    <div className="pq-groups" role="group" aria-label="Party orders to show">{groups.map((group) => <button key={group.key} type="button" data-group={group.key} aria-pressed={searching && !picked ? false : current.key === group.key} onClick={() => setPicked(group.key)}><b>{group.orders.length}</b><span>{group.label}</span></button>)}</div>
    {isError && <div className="pq-none" role="alert">Could not load the party orders.<button type="button" onClick={() => refetch()}>Try again</button></div>}
    {isLoading ? <div className="po-list" role="status" aria-label="Loading party orders"><div className="po-ghost" /><div className="po-ghost" /><div className="po-ghost" /></div>
      : shown.length ? <div className="po-list">{shown.map((order) => <PartyOrderCard key={order.id} order={order} />)}</div>
        : !isError && <div className="pq-none">{searching ? <>No booking matches “{words.trim()}”<button type="button" onClick={() => { setWords(""); setPicked(null); }}>Clear search</button></> : orders.length ? current.empty : "Party bookings will show up here."}</div>}
  </main>;
}
