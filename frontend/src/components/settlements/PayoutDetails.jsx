import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { rupees } from "@/lib/expenseBills";
import { downloadBlob } from "@/lib/partnerReports";
import { METHODS, lineTitle, linesCsv, steps } from "@/lib/settlements";
import { getSettlementLines } from "@/services/settlements-service";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** How a total became the amount that reached the bank. Bar lengths are relative to what customers paid. */
export function Steps({ total, net }) {
  const list = steps(total, net), most = Math.max(...list.map(step => Math.abs(step.value)), 1);
  return <ul className="stl-steps">{list.map(step => <li key={step.key} data-step={step.key}>
    <span>{step.label}</span><b>{step.value < 0 ? `− ${rupees(-step.value)}` : rupees(step.value)}</b>
    <i aria-hidden="true"><em style={{ width: `${Math.max(1, Math.abs(step.value) / most * 100)}%` }} /></i></li>)}</ul>;
}

export function PayoutDetails({ row }) {
  const [shown, setShown] = useState(20), [place, setPlace] = useState("");
  const query = useQuery({ queryKey: ["settlements", "lines", row.id, row.complete], queryFn: () => getSettlementLines(row.id), staleTime: 60000 });
  const places = useMemo(() => [...new Set((query.data || []).map(line => line.location).filter(Boolean))].sort(), [query.data]);
  const lines = (query.data || []).filter(line => !place || line.location === place);
  const copy = async () => { try { await navigator.clipboard.writeText(row.utr); toast.success("Bank reference copied"); } catch { toast.error("Couldn't copy. Press and hold the number instead."); } };
  return <div className="stl-more">
    <dl className="stl-ids">
      {row.utr && <div><dt>Bank reference (UTR)</dt><dd>{row.utr}<button type="button" onClick={copy} aria-label="Copy bank reference"><CopyIcon size={18} /></button></dd></div>}
      <div><dt>Settlement ID</dt><dd>{row.id}</dd></div>
    </dl>
    {row.status === "failed" ? <p className="stl-note" data-kind="bad">The bank didn&apos;t accept this payout. Razorpay usually tries again. Check your bank account details in the Razorpay dashboard if it stays failed.</p>
      : row.complete ? <Steps total={row} net={row.amount} /> : <p className="stl-note">Razorpay hasn&apos;t shared the full breakdown yet. It is checked again automatically.</p>}
    {query.isPending ? <p role="status">Loading payments…</p> : query.isError ? <p role="alert">Payments couldn&apos;t be loaded. <button type="button" className="stl-link" onClick={() => query.refetch()}>Try again</button></p> : query.data.length > 0 && <>
      <div className="stl-linehead"><h3>{lines.length} {lines.length === 1 ? "entry" : "entries"}</h3>
        {places.length > 1 && <select aria-label="Location" value={place} onChange={event => { setPlace(event.target.value); setShown(20); }}><option value="">All locations</option>{places.map(name => <option key={name}>{name}</option>)}</select>}
        <button type="button" className="stl-tool" onClick={() => downloadBlob(new Blob([linesCsv(lines)], { type: "text/csv" }), `${row.id}.csv`, "text/csv")}><DownloadSimpleIcon size={18} />CSV</button></div>
      <ul className="stl-lines">{lines.slice(0, shown).map(line => <li key={`${line.type}-${line.entityId}`} data-type={line.type}>
        <div><strong>{lineTitle(line)}</strong><small>{[line.type === "refund" && "Refund", line.location, METHODS[line.method] || line.method, line.createdAt && time.format(new Date(line.createdAt))].filter(Boolean).join(" · ")}</small></div>
        <div><b>{Number(line.net) < 0 ? `− ${rupees(-line.net)}` : rupees(line.net)}</b>{line.type === "payment" && <small>of {rupees(line.amount)}</small>}</div></li>)}</ul>
      {lines.length > shown && <button type="button" className="stl-link" onClick={() => setShown(shown + 50)}>Show more ({lines.length - shown} left)</button>}
    </>}
  </div>;
}
