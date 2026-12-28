import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BankIcon, CertificateIcon, FileTextIcon, FolderSimpleIcon, HandshakeIcon, IdentificationCardIcon, ListIcon, PencilSimpleIcon, PlusIcon, ReceiptIcon, SealCheckIcon, StampIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { Cabinet } from "@/components/company-documents/Cabinet";
import { DirectorSheet, SignerSheet } from "@/components/company-documents/DirectorSheet";
import { AddDocuments, DocumentSheet } from "@/components/company-documents/DocumentSheets";
import { useSidebar } from "@/components/ui/sidebar";
import { CATEGORIES, expiry } from "@/lib/companyDocuments";
import { todayInIndia } from "@/lib/partnerAdmin";
import { ROLE } from "@/lib/roles";
import { getCompanyDocuments } from "@/services/company-documents-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";
import "@/styles/admin-screens.css";
import "@/styles/mrp-compact.css";
import "@/styles/partner-onboarding.css";
import "@/styles/partner-admin.css";
import "@/styles/company-documents.css";

export const Route = createFileRoute("/admin/company-documents")({
  component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><CompanyDocuments /></RoleGuard>,
});

const ICONS = { IDENTITY: IdentificationCardIcon, REGISTRATION: CertificateIcon, TAX: ReceiptIcon, LICENCE: StampIcon, BANK: BankIcon, AGREEMENT: HandshakeIcon, OTHER: FolderSimpleIcon };

function CompanyDocuments() {
  const queryClient = useQueryClient(), { toggleSidebar } = useSidebar();
  const [kind, setKind] = useState("ALL"), [search, setSearch] = useState(""), [sheet, setSheet] = useState(null); // { type: "add" | "paper" | "director" | "signer", item? }
  const saved = useQuery({ queryKey: ["company-documents"], queryFn: getCompanyDocuments });
  const directors = saved.data?.directors || [], today = todayInIndia(), nameOf = Object.fromEntries(directors.map(({ id, name }) => [id, name]));
  const papers = (saved.data?.documents || []).map(paper => ({ ...paper, ends: expiry(paper.expiresOn, today) }));
  const counts = papers.reduce((all, { category }) => ({ ...all, [category]: (all[category] || 0) + 1 }), {}), renew = papers.filter(({ ends }) => ends && ends.state !== "fine").length;
  const find = search.trim().toLowerCase(), rank = { over: 0, soon: 1 };
  // Whatever needs renewing comes first, then the newest.
  const shown = papers.filter(paper => (kind === "ALL" || paper.category === kind) && `${paper.title} ${paper.fileName} ${nameOf[paper.directorId] || "company"} ${CATEGORIES[paper.category].label}`.toLowerCase().includes(find)).sort((a, b) => (rank[a.ends?.state] ?? 2) - (rank[b.ends?.state] ?? 2));
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ["company-documents"] }); queryClient.invalidateQueries({ queryKey: ["partner-terms"] }); };
  const done = message => { refresh(); setSheet(null); if (message) toast.success(message); };

  return <main className="kh mx pa pa-screen cd">
    <section className="ptn-hero is-list">
      <div className="pa-bar"><button type="button" className="pa-glass pa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon weight="bold" /></button></div>
      <div className="ptn-hero-text"><h1>Company documents</h1><p>{renew ? `${renew} ${renew === 1 ? "needs" : "need"} renewing` : "Only super admins can open this"}</p>
        <button type="button" className="pa-gold" onClick={() => setSheet({ type: "add" })}><PlusIcon weight="bold" />Add</button></div>
      <Cabinet />
    </section>
    <section className="pa-body">
      {saved.isPending && <p className="kh-empty" role="status">Loading…</p>}
      {saved.isError && <p className="kh-empty" role="alert"><b>The documents couldn&apos;t be loaded</b><button type="button" className="kh-link" onClick={() => saved.refetch()}>Try again</button></p>}
      {saved.isSuccess && <>
        <div className="cd-head"><h2>Directors</h2>{directors.length > 0 && <button type="button" className="kh-link" onClick={() => setSheet({ type: "director" })}>Add director</button>}</div>
        {!directors.length && <button type="button" className="pa-more" onClick={() => setSheet({ type: "director" })}><PlusIcon weight="bold" />Add a director and their signature</button>}
        {directors.length > 0 && <ul className="cd-directors">{directors.map(director => <li key={director.id} className={director.signs ? "is-signer" : ""}>
          <div className="cd-paper">{director.signature ? <img src={director.signature} alt={`Signature of ${director.name}`} /> : <span>No signature yet</span>}</div>
          <div className="cd-person"><p className="cd-name"><b>{director.name}</b>{director.title}</p><button type="button" className="cd-edit" aria-label={`Edit ${director.name}`} onClick={() => setSheet({ type: "director", item: director })}><PencilSimpleIcon weight="bold" /></button></div>
          {director.signs ? <p className="cd-signs"><SealCheckIcon weight="fill" />Signs invoices and agreements</p> : director.signature ? <button type="button" className="cd-use" onClick={() => setSheet({ type: "signer", item: director })}>Use for invoices and agreements</button> : <button type="button" className="cd-use" onClick={() => setSheet({ type: "director", item: director })}>Add their signature</button>}
        </li>)}</ul>}
        <div className="cd-head"><h2>Documents</h2></div>
        {papers.length > 0 && <div className="cd-kinds" role="group" aria-label="Show">{[["ALL", { label: "All" }], ...Object.entries(CATEGORIES).filter(([key]) => counts[key] || kind === key)].map(([key, { label }]) => <button key={key} type="button" data-kind={key} aria-pressed={kind === key} onClick={() => setKind(key)}>{label}<b>{key === "ALL" ? papers.length : counts[key] || 0}</b></button>)}</div>}
        {papers.length > 6 && <input type="search" className="pa-find" aria-label="Search documents" placeholder="Name, person or type" value={search} onChange={e => setSearch(e.target.value)} />}
        {!papers.length && <button type="button" className="cd-empty" onClick={() => setSheet({ type: "add" })}><FileTextIcon weight="duotone" /><b>Keep every company paper here</b><span>PAN cards, LLP papers, GST, FSSAI, bank papers and agreements. We warn you before one runs out.</span></button>}
        {papers.length > 0 && !shown.length && <p className="kh-empty">No document matches that. <button type="button" className="kh-link" onClick={() => { setKind("ALL"); setSearch(""); }}>Show all</button></p>}
        {shown.length > 0 && <ul className="cd-papers">{shown.map(paper => { const Icon = ICONS[paper.category]; return <li key={paper.id}><button type="button" data-kind={paper.category} onClick={() => setSheet({ type: "paper", item: paper })}><i><Icon weight="duotone" /></i><span><b>{paper.title}</b><small>{nameOf[paper.directorId] || CATEGORIES[paper.category].label}</small></span>{paper.ends && <em className={`cd-ends is-${paper.ends.state}`}>{paper.ends.text}</em>}</button></li>; })}</ul>}
      </>}
    </section>
    {sheet?.type === "add" && <AddDocuments directors={directors} onSaved={refresh} onClose={() => setSheet(null)} />}
    {sheet?.type === "paper" && <DocumentSheet paper={sheet.item} directors={directors} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === "director" && <DirectorSheet director={sheet.item} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === "signer" && <SignerSheet director={sheet.item} onDone={done} onClose={() => setSheet(null)} />}
  </main>;
}
