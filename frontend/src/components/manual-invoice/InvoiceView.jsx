import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, FilePdfIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { rupees } from "@/lib/expenseBills";
import { discountAfterTax, invoiceError, itemAmount, sourceLabel } from "@/lib/manualInvoice";
import { cancelManualInvoice, finalizeManualInvoice, getManualInvoice, getManualInvoicePdfUrl } from "@/services/manual-invoice-service";

export const STATUS = { DRAFT: "Draft", FINALIZED: "Finalized", CANCELLED: "Cancelled" };
export const shortDate = date => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

async function openPdf(invoice, download) {
  try {
    const url = await getManualInvoicePdfUrl(invoice.id);
    if (!download) { window.open(url, "_blank", "noopener"); return; }
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(invoice.invoiceNumber || `draft-invoice-${invoice.id}`).replace(/[^a-z0-9._-]+/gi, "-")}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    toast.error("The PDF couldn't be made. Try again.");
  }
}

/** One invoice as its paper receipt, with everything that can be done to it. */
export function InvoiceView({ id, onEdit, onClose }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(null); // null | "finalize" | "cancel"
  const [reason, setReason] = useState("");
  const query = useQuery({ queryKey: ["manual-invoice", id], queryFn: () => getManualInvoice(id) });
  const invoice = query.data;
  const act = useMutation({
    mutationFn: action => (action === "finalize" ? finalizeManualInvoice(id) : cancelManualInvoice(id, reason.trim())),
    onSuccess: (saved, action) => {
      queryClient.setQueryData(["manual-invoice", id], saved);
      queryClient.invalidateQueries({ queryKey: ["manual-invoices"] });
      setAsking(null);
      toast.success(action === "finalize" ? `Finalized as ${saved.invoiceNumber}` : "Invoice cancelled");
    },
  });
  const ask = next => { act.reset(); setAsking(next); };
  const discountFirst = invoice && Number(invoice.discountAmount) > 0 && !discountAfterTax(invoice);
  const draft = invoice?.status === "DRAFT";

  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="kh kh-sheet sm:max-w-md">
      <DialogTitle className="kh-title">{invoice ? invoice.invoiceNumber || "Draft invoice" : "Invoice"}</DialogTitle>
      {query.isLoading && <p className="kh-note" role="status">Loading…</p>}
      {query.isError && <p className="kh-error" role="alert">This invoice couldn't be loaded. <button type="button" className="kh-link" onClick={() => query.refetch()}>Try again</button></p>}
      {invoice && <>
        <article className="kh-receipt">
          <header><h2 className="kh-title">{invoice.customerName}</h2>
            {invoice.customerGstin && <p>GSTIN {invoice.customerGstin}</p>}
            <p>{shortDate(invoice.invoiceDate)}, {sourceLabel(invoice.sourceType)}</p>
            <p style={{ marginTop: 8 }}><span className={`iv-tag iv-${invoice.status}`}>{STATUS[invoice.status]}</span></p></header>
          <ul className="kh-lines">{invoice.lineItems.map(line => <li key={line.id} className="kh-line">
            <span className="kh-main"><span className="kh-name">{line.description}</span><span className="kh-sub">{Number(line.quantity)} × {rupees(line.unitPrice)}, {Number(line.gstRate)}% GST</span></span>
            <span className="kh-amount">{rupees(itemAmount(line))}</span></li>)}</ul>
          {discountFirst && <><div className="kh-sum"><span>Items</span><span>{rupees(Number(invoice.taxableAmount) + Number(invoice.discountAmount))}</span></div><div className="kh-sum"><span>Discount</span><span>−{rupees(invoice.discountAmount)}</span></div></>}
          <div className="kh-sum"><span>Before GST</span><span>{rupees(invoice.taxableAmount)}</span></div>
          {invoice.interState
            ? <div className="kh-sum"><span>IGST</span><span>{rupees(invoice.igstAmount)}</span></div>
            : <><div className="kh-sum"><span>CGST</span><span>{rupees(invoice.cgstAmount)}</span></div><div className="kh-sum"><span>SGST</span><span>{rupees(invoice.sgstAmount)}</span></div></>}
          {Number(invoice.discountAmount) > 0 && !discountFirst && <div className="kh-sum"><span>Discount</span><span>−{rupees(invoice.discountAmount)}</span></div>}
          <div className="kh-sum kh-grand"><span>Total</span><b>{rupees(invoice.grandTotal)}</b></div>
          {invoice.notes && <p className="kh-note" style={{ marginTop: 12 }}>{invoice.notes}</p>}
          {invoice.cancelReason && <p className="kh-note" style={{ marginTop: 12 }}>Cancelled: {invoice.cancelReason}</p>}
        </article>
        {asking ? <div className="iv-confirm">
          {asking === "finalize"
            ? <><b>Finalize this invoice?</b><p className="kh-note">It gets its invoice number and can't be edited after this. Check the name, GSTIN and amounts first.</p></>
            : <label><b>{draft ? "Cancel this draft?" : "Cancel this invoice?"}</b><p className="kh-note">This can't be undone.</p><textarea aria-label="Reason" placeholder="Reason, such as wrong amount" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>}
          {act.isError && <p role="alert" className="kh-error" style={{ marginTop: 8 }}>{invoiceError(act.error, "That didn't work. Try again.")}</p>}
          <div className="kh-actions"><button type="button" className="kh-btn" onClick={() => ask(null)}>Go back</button>
            <button type="button" className="kh-btn kh-go" disabled={act.isPending || (asking === "cancel" && reason.trim().length < 3)} onClick={() => act.mutate(asking)}>{act.isPending ? "Working…" : asking === "finalize" ? "Finalize" : "Cancel invoice"}</button></div>
        </div> : <div className="iv-duo">
          {draft && <button type="button" className="kh-btn kh-go iv-all" onClick={() => ask("finalize")}>Finalize invoice</button>}
          <button type="button" className="kh-btn" onClick={() => openPdf(invoice)}><FilePdfIcon />{draft ? "Preview PDF" : "Open PDF"}</button>
          <button type="button" className="kh-btn" onClick={() => openPdf(invoice, true)}><DownloadSimpleIcon />Download</button>
          {draft && <button type="button" className="kh-btn" onClick={() => onEdit(invoice)}>Edit draft</button>}
          {invoice.status !== "CANCELLED" && <button type="button" className={`kh-btn kh-danger ${draft ? "" : "iv-all"}`} onClick={() => ask("cancel")}>{draft ? "Cancel draft" : "Cancel invoice"}</button>}
        </div>}
      </>}
    </DialogContent>
  </Dialog>;
}
InvoiceView.propTypes = { id: PropTypes.number.isRequired, onEdit: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
