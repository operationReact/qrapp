import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EMPTY_PARTNER, partnerBody, partnerError, partnerProblem } from "@/lib/partnerAdmin";
import { PartnerLogo } from "./PartnerLogo";

const CAPITALS = ["gstin", "pan", "ifsc", "tan"], TAX = ["gstin", "pan", "tan", "fssai"], BANK = ["accountHolderName", "bankName", "accountNumber", "ifsc", "upiId"];

/** Adds a partner, or edits the one given. Everything needed is at the top; tax and bank details can wait. */
export function PartnerForm({ partner, saving, error, onSave, onClose }) {
  const [form, setForm] = useState(() => ({ ...EMPTY_PARTNER, ...partner, accountNumber: "", gstRegistered: Boolean(partner?.gstRegistered) }));
  const [logo, setLogo] = useState(null), [logoProblem, setLogoProblem] = useState("");
  const [tried, setTried] = useState(false), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(false);
  useEffect(() => () => { if (logo) URL.revokeObjectURL(logo.url); }, [logo]);
  const change = patch => { setDirty(true); setForm(current => ({ ...current, ...patch })); }, problem = partnerProblem(form);
  const [taxOpen, setTaxOpen] = useState(() => Boolean(partner && TAX.some(key => partner[key]))), [bankOpen, setBankOpen] = useState(() => Boolean(partner?.maskedAccountNumber || partner?.upiId));
  function choose(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) { setLogoProblem("Choose a PNG or JPG up to 2 MB."); return; }
    setLogoProblem(""); setDirty(true); setLogo({ file, url: URL.createObjectURL(file) });
  }
  function submit(e) {
    e.preventDefault();
    if (saving) return;
    setTried(true);
    if (!problem) { onSave(partnerBody(form, partner), logo?.file); return; }
    if (TAX.includes(problem.field)) setTaxOpen(true);
    if (BANK.includes(problem.field)) setBankOpen(true);
    requestAnimationFrame(() => { const input = document.getElementById(`partner-${problem.field}`); input?.scrollIntoView({ block: "center" }); input?.focus({ preventScroll: true }); });
  }
  const field = (name, label, { full, ...input } = {}) => { const bad = tried && problem?.field === name; return <label className={`kh-field ${full ? "mx-full" : ""}`}>{label}<input id={`partner-${name}`} type="text" autoComplete="off" value={form[name] ?? ""} aria-invalid={bad || undefined} onChange={e => change({ [name]: CAPITALS.includes(name) ? e.target.value.toUpperCase() : e.target.value })} {...input} />{bad && <span className="pf-bad">{problem.message}</span>}</label>; };
  const close = () => { if (saving) return; if (dirty) setLeaving(true); else onClose(); };

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form sm:max-w-lg" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{partner ? "Edit partner" : "Add partner"}</DialogTitle></header>
      <form id="partner-form" className="pf-body" noValidate onSubmit={submit}>
        <div className="mx-full pa-logoline"><PartnerLogo partner={partner} preview={logo?.url} /><label className="kh-btn">{logo || partner?.logoUrl ? "Change logo" : "Add logo"}<input type="file" aria-label="Partner logo" accept="image/png,image/jpeg" className="kh-sr" disabled={saving} onChange={choose} /></label>{logo && <button type="button" className="kh-btn" onClick={() => setLogo(null)}>Undo</button>}{logoProblem && <span role="alert" className="pf-bad">{logoProblem}</span>}</div>
        {field("displayName", "Partner name", { full: true, maxLength: 200, placeholder: "UrbanWrk" })}
        {field("legalName", "Registered company name", { full: true, maxLength: 200 })}
        {field("primaryContactName", "Contact person", { maxLength: 160 })}
        {field("primaryContactPhone", "Phone", { type: "tel", inputMode: "tel", maxLength: 20 })}
        {field("primaryContactEmail", "Email", { full: true, type: "email", inputMode: "email", maxLength: 254 })}
        {field("alternateContactPhone", "Other phone", { type: "tel", inputMode: "tel", maxLength: 20, placeholder: "Optional" })}
        {field("businessType", "Type of business", { placeholder: "Optional" })}
        {field("registeredAddress", "Address", { full: true, placeholder: "Optional" })}
        {field("city", "City")}{field("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}{field("state", "State", { full: true })}
        <details className="kh-more mx-full" open={taxOpen} onToggle={e => setTaxOpen(e.currentTarget.open)}><summary>Tax details<CaretRightIcon weight="bold" /></summary><div className="pa-two">
          {field("gstin", "GSTIN", { full: true, maxLength: 15 })}{field("pan", "PAN", { maxLength: 10 })}{field("tan", "TAN", { maxLength: 10 })}{field("fssai", "FSSAI", { full: true, inputMode: "numeric" })}
          <label className="mx-full pa-check"><input type="checkbox" checked={form.gstRegistered} onChange={e => change({ gstRegistered: e.target.checked })} />Registered for GST</label></div></details>
        <details className="kh-more mx-full" open={bankOpen} onToggle={e => setBankOpen(e.currentTarget.open)}><summary>Bank details<CaretRightIcon weight="bold" /></summary><div className="pa-two">
          {field("accountHolderName", "Name on the account", { full: true })}{field("accountNumber", "Account number", { full: true, inputMode: "numeric", placeholder: partner?.maskedAccountNumber ? `${partner.maskedAccountNumber} (saved)` : "" })}{field("bankName", "Bank")}{field("ifsc", "IFSC", { maxLength: 11 })}{field("upiId", "UPI ID", { full: true })}</div></details>
      </form>
      {error && <p role="alert" className="iv-alert">{partnerError(error, "That didn't save. Try again.")}</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><button type="submit" form="partner-form" className="kh-btn kh-go" style={{ flex: 1 }} disabled={saving}>{saving ? "Saving…" : partner ? "Save changes" : "Add partner"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
PartnerForm.propTypes = { partner: PropTypes.object, saving: PropTypes.bool, error: PropTypes.object, onSave: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
