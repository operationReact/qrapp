import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlassIcon, PlusIcon, UsersIcon, XIcon } from "@phosphor-icons/react";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { rupees } from "@/lib/expenseBills";
import { invoiceToForm, SOURCE_TYPES } from "@/lib/manualInvoice";
import { InvoiceForm } from "@/components/manual-invoice/InvoiceForm";
import { InvoiceView, shortDate, STATUS } from "@/components/manual-invoice/InvoiceView";
import { CUSTOMERS_KEY, SavedCustomersDialog } from "@/components/manual-invoice/SavedCustomersDialog";
import { listInvoiceCustomers, listManualInvoices } from "@/services/manual-invoice-service";
import "@/styles/expense-khata.css";
import "@/styles/promotion-form.css";
import "@/styles/manual-invoice.css";

export const Route = createFileRoute("/admin/(operations)/manual-invoices")({
  component: () => (
    <RoleGuard roles={[ROLE.SUPER_ADMIN, ROLE.ADMIN]}>
      <ManualInvoicesPage />
    </RoleGuard>
  ),
});

const TABS = [["", "All"], ["DRAFT", "Drafts"], ["FINALIZED", "Finalized"], ["CANCELLED", "Cancelled"]];

function ManualInvoicesPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState({ status: "", sourceType: "", search: "", page: 0 });
  const [screen, setScreen] = useState(null); // null | { name: "form", initial? } | { name: "view", id } | { name: "customers" }
  const narrow = patch => setFilter(current => ({ ...current, page: 0, ...patch }));
  const invoices = useQuery({ queryKey: ["manual-invoices", filter], queryFn: () => listManualInvoices({ ...filter, size: 20 }), placeholderData: keepPreviousData });
  const customers = useQuery({ queryKey: CUSTOMERS_KEY, queryFn: listInvoiceCustomers });
  const rows = invoices.data?.content ?? [], pages = invoices.data?.totalPages ?? 1;
  const filtered = filter.status || filter.sourceType || filter.search;

  const saved = invoice => {
    queryClient.setQueryData(["manual-invoice", invoice.id], invoice);
    queryClient.invalidateQueries({ queryKey: ["manual-invoices"] });
    setScreen({ name: "view", id: invoice.id });
  };

  return <main className="kh kh-page">
    <div className="kh-dock iv-dock">
      <button type="button" className="kh-scan" disabled={customers.isLoading} onClick={() => setScreen({ name: "form" })}><PlusIcon weight="bold" />New invoice</button>
      <button type="button" onClick={() => setScreen({ name: "customers" })}><UsersIcon />Customers</button>
    </div>
    <section>
      <div className="kh-tabs" role="tablist" aria-label="Invoice status">{TABS.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={filter.status === value} onClick={() => narrow({ status: value })}>{label}</button>)}</div>
      <div className="iv-filter">
        <div className="kh-search"><MagnifyingGlassIcon /><input type="text" aria-label="Search invoices" placeholder="Search" value={filter.search} onChange={e => narrow({ search: e.target.value })} />{filter.search && <button type="button" aria-label="Clear search" onClick={() => narrow({ search: "" })}><XIcon /></button>}</div>
        <select aria-label="Type" value={filter.sourceType} onChange={e => narrow({ sourceType: e.target.value })}><option value="">All types</option>{SOURCE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      {invoices.isLoading && <p className="kh-empty" role="status">Loading…</p>}
      {invoices.isError && <p className="kh-empty" role="alert"><b>Invoices couldn't be loaded</b><button type="button" className="kh-link" onClick={() => invoices.refetch()}>Try again</button></p>}
      {invoices.isSuccess && !rows.length && <p className="kh-empty">{filtered ? <><b>No invoices match</b>Try another name, number or tab.</> : <><b>No invoices yet</b>Tap New invoice to bill a party, event or bulk order.</>}</p>}
      {rows.length > 0 && <ul className="kh-rows iv-rows">{rows.map(row => <li key={row.id}><button type="button" className={`kh-row ${row.status === "CANCELLED" ? "kh-void" : ""}`} onClick={() => setScreen({ name: "view", id: row.id })}>
        <span className="kh-mark" aria-hidden="true">{row.customerName.charAt(0).toUpperCase()}</span>
        <span className="kh-main"><span className="kh-name">{row.customerName}</span><span className="kh-sub">{row.invoiceNumber || shortDate(row.invoiceDate)}</span></span>
        <span className="kh-end"><span className="kh-amount">{rupees(row.grandTotal)}</span>{row.status === "FINALIZED" ? <span className="kh-sub">{shortDate(row.invoiceDate)}</span> : <span><span className={`iv-tag iv-${row.status}`}>{STATUS[row.status]}</span></span>}</span>
      </button></li>)}</ul>}
      {pages > 1 && <div className="iv-pages"><button type="button" className="kh-btn" disabled={filter.page === 0} onClick={() => setFilter(f => ({ ...f, page: f.page - 1 }))}>Newer</button><span>Page {filter.page + 1} of {pages}</span><button type="button" className="kh-btn" disabled={filter.page + 1 >= pages} onClick={() => setFilter(f => ({ ...f, page: f.page + 1 }))}>Older</button></div>}
    </section>
    {screen?.name === "customers" && <SavedCustomersDialog query={customers} onClose={() => setScreen(null)} />}
    {screen?.name === "view" && <InvoiceView id={screen.id} onEdit={invoice => setScreen({ name: "form", initial: invoiceToForm(invoice) })} onClose={() => setScreen(null)} />}
    {screen?.name === "form" && <InvoiceForm initial={screen.initial} customers={customers.data ?? []} onSaved={saved} onClose={() => setScreen(null)} />}
  </main>;
}
