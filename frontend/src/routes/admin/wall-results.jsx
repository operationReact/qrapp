import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { today } from "@/components/admin/ExpenseBills";
import { PERIODS, periodRange } from "@/lib/expenseBills";
import { payWallReward, wallResults } from "@/services/wall-service";
import { rupees } from "@/lib/wall";
import "@/styles/party-admin.css";

export const Route = createFileRoute("/admin/wall-results")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><WallResults /></RoleGuard> });
const parties = n => `${n} ${n === 1 ? "party" : "parties"}`;

function WallResults() {
  const client = useQueryClient(), [range, setRange] = useState(() => periodRange("month", today())), [paying, setPaying] = useState(null);
  const query = useQuery({ queryKey: ["admin", "wall-results", range], queryFn: () => wallResults(range) }), r = query.data;
  const pay = useMutation({ mutationFn: payWallReward, onSuccess: () => toast.success("Paid into the host's wallet."), onError: error => toast.error(error?.response?.data?.message || "The reward wasn't paid. Please try again."),
    onSettled: () => { setPaying(null); client.invalidateQueries({ queryKey: ["admin", "wall-results"] }); } });
  const steps = r ? [["Saw the wall", r.saw], ["Tapped Book", r.tapped], ["Asked for a party", r.asked], ["Party done", r.done]] : [], most = Math.max(1, ...steps.map(([, n]) => n));
  return <main className="pa" data-testid="wall-results">
    <header><h1>Wall Results</h1><p>Parties that came from the Wall of Happiness.</p></header>
    <div className="pa-tabs" role="group" aria-label="Period">{Object.entries(PERIODS).map(([key, label]) => { const p = periodRange(key, today()); return <button key={key} type="button" aria-pressed={p.from === range.from && p.to === range.to} onClick={() => setRange(p)}>{label}</button>; })}</div>
    {query.isPending ? <p role="status">Loading results…</p> : query.isError ? <p role="alert">Results could not be loaded. <button type="button" className="pa-link" onClick={() => query.refetch()}>Try again</button></p> : <>
      <section className="pa-hero"><span>Sales from finished parties</span><strong>{rupees(r.sales)}</strong><dl><div><dt>Profit</dt><dd>{r.done > 0 && r.withoutProfit === r.done ? "No costs yet" : rupees(r.profit)}</dd></div><div><dt>Parties done</dt><dd>{r.done}</dd></div><div><dt>Rewards paid</dt><dd>{rupees(r.rewardsPaid)}</dd></div></dl></section>
      {r.withoutProfit > 0 && r.withoutProfit < r.done && <p className="pa-note">{parties(r.withoutProfit)} without food costs, so real profit is different.</p>}
      {r.waiting > 0 && <Link to="/admin/hall-of-happiness" className="pa-wait"><span><b>{r.waiting} {r.waiting === 1 ? "photo" : "photos"} waiting</b>Check them before they go on the wall</span><i>Review</i></Link>}
      <section className="pa-card"><h2>From a photo to a party</h2><ol className="pa-steps">{steps.map(([name, n], i) => <li key={name}><span>{name}</span><i aria-hidden="true"><i style={{ width: `${n / most * 100}%` }} data-step={i} /></i><b>{n}</b></li>)}</ol><p>Signed-in people, each counted once. Parties are counted by the day they were booked.</p></section>
      {r.rewardsDue.length > 0 && <section className="pa-card"><h2>Rewards to pay</h2><ul className="pa-list">{r.rewardsDue.map(due => <li key={due.partyOrderId}><span><b>{due.hostName || due.hostPhone}</b><small>{[due.title, `party #${due.partyOrderId}`, due.partyValue && rupees(due.partyValue)].filter(Boolean).join(", ")}</small></span>
        {paying === due.partyOrderId ? <span className="pa-buttons"><button type="button" onClick={() => setPaying(null)}>Not yet</button><button type="button" className="pa-save" disabled={pay.isPending} onClick={() => pay.mutate(due.partyOrderId)}>Yes, pay {rupees(due.amount)}</button></span> : <button type="button" className="pa-save" onClick={() => setPaying(due.partyOrderId)}>Pay {rupees(due.amount)}</button>}</li>)}</ul><p>Check that the party was paid for before you pay the reward.</p></section>}
      <section className="pa-card"><h2>Posts that bring parties</h2>{r.top.length === 0 ? <p>No party has come from a post in this period yet.</p> : <ul className="pa-list">{r.top.map(post => <li key={post.id}><img src={post.thumbnailUrl} alt="" /><span><b>{post.title || "A Bro & Bro celebration"}</b><small>{parties(post.asked)} asked, {post.done} done</small></span><b>{rupees(post.sales)}</b></li>)}</ul>}</section>
      <Link to="/admin/party-menus" className="pa-link">{Number(r.reward) > 0 ? `Hosts earn ${rupees(r.reward)} for each party. Change it` : "Rewards for hosts are off. Set an amount"}</Link></>}
  </main>;
}
