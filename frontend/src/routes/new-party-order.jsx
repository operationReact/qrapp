import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import BackLink from "@/components/shared/BackLink";
import Navbar from "@/components/shared/Navbar";
import PartyPlanner from "@/components/wall/PartyPlanner";
import "@/styles/wall.css";

export const Route = createFileRoute("/new-party-order")({
  validateSearch: search => (Number.isInteger(Number(search.from)) && Number(search.from) > 0 ? { from: Number(search.from) } : {}),
  component: NewPartyOrderPage,
});

function NewPartyOrderPage() {
  const { from } = Route.useSearch();
  return <div className="page-shell"><Navbar /><main className="wl-page wl-party"><BackLink to="/party-orders" className="wl-back"><ArrowLeftIcon size={20} /> Back</BackLink><PartyPlanner key={from ?? "new"} from={from} /></main></div>;
}
