import { createFileRoute } from "@tanstack/react-router";
import Navbar from "@/components/shared/Navbar";
import { partyEntrance } from "@/components/party/partyEntrance";
import PartyPlanner from "@/components/wall/PartyPlanner";

const whole = (value, most) => { const n = Number(value); return Number.isInteger(n) && n > 0 && n <= most ? n : undefined; };
export const Route = createFileRoute("/new-party-order")({
  validateSearch: search => { const from = whole(search.from, Number.MAX_SAFE_INTEGER), step = whole(search.step, 5); return { ...(from ? { from } : {}), ...(step > 1 ? { step } : {}) }; },
  beforeLoad: partyEntrance,
  component: NewPartyOrderPage,
});

function NewPartyOrderPage() {
  const { from, step } = Route.useSearch();
  return <div className="page-shell pl-shell"><div className="pl-nav"><Navbar /></div><main><PartyPlanner key={from ?? "new"} from={from} step={step} /></main></div>;
}
