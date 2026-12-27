import { flushSync } from "react-dom";
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EMPTY_PARTNER, partnerBody, partnerError, partnerProblem } from "@/lib/partnerAdmin";
import { PartnerLogo } from "./PartnerLogo";

const CAPITALS = ["gstin", "pan", "ifsc", "tan"], TAX = ["gstin", "pan", "tan", "fssai"], BANK = ["accountHolderName", "bankName", "accountNumber", "ifsc", "upiId"];

const SECTIONS = [["basics", "Contact"], ["company", "Company"], ["bank", "Bank"]], COMPANY = ["pincode", ...TAX];

/** Adding asks only for what an invitation needs; the partner fills in the rest online. Editing shows everything, a screen at a time. */
export function PartnerForm({ partner, locations, saving, error, onSave, onClose }) {
  const [form, setForm] = useState(() => ({ ...EMPTY_PARTNER, ...partner, accountNumber: "", gstRegistered: Boolean(partner?.gstRegistered) }));
  const [section, setSection] = useState("basics"), [place, setPlace] = useState(null);
  const [logo, setLogo] = useState(null), [logoProblem, setLogoProblem] = useState("");
  const [tried, setTried] = useState(false), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(false);
  useEffect(() => () => { if (logo) URL.revokeObjectURL(logo.url); }, [logo]);
  const change = patch => { setDirty(true); setForm(current => ({ ...current, ...patch })); }, problem = partnerProblem(form);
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
    if (!problem) { onSave(partnerBody(form, partner), logo?.file, place); return; }
    // Open the section and move there at once. A moment later could pull the cursor away from what is being typed.
    flushSync(() => setSection(COMPANY.includes(problem.field) ? "company" : BANK.includes(problem.field) ? "bank" : "basics"));
    const input = document.getElementById(`partner-${problem.field}`); input?.scrollIntoView({ block: "center" }); input?.focus({ preventScroll: true });
  }
  const field = (name, label, { full, ...input } = {}) => { const bad = tried && problem?.field === name; return <label className={`kh-field ${full ? "mx-full" : ""}`}>{label}<input id={`partner-${name}`} type="text" autoComplete="off" value={form[name] ?? ""} aria-invalid={bad || undefined} onChange={e => change({ [name]: CAPITALS.includes(name) ? e.target.value.toUpperCase() : e.target.value })} {...input} />{bad && <span className="pf-bad">{problem.message}</span>}</label>; };
  const close = () => { if (saving) return; if (dirty) setLeaving(true); else onClose(); };

  return <Dialog open onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form sm:max-w-lg" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{partner ? "Edit partner" : "Add partner"}</DialogTitle></header>
      {partner && <div className="pa-sections"><div className="pf-seg" role="group" aria-label="Partner details">{SECTIONS.map(([key, label]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}>{label}</button>)}</div></div>}
      <form id="partner-form" className="pf-body" noValidate onSubmit={submit}>
        {section === "basics" && <>
          <div className="mx-full pa-named"><label className="pa-pick" title="Partner logo"><PartnerLogo partner={partner} preview={logo?.url} /><span>{logo || partner?.logoUrl ? "Change" : "Logo"}</span><input type="file" aria-label="Partner logo" accept="image/png,image/jpeg" className="kh-sr" disabled={saving} onChange={choose} /></label>{field("displayName", "Partner name", { maxLength: 200 })}</div>
          {logoProblem && <p role="alert" className="pf-bad mx-full">{logoProblem}</p>}
          {field("primaryContactName", "Contact person", { maxLength: 160 })}
          {field("primaryContactPhone", "Mobile", { type: "tel", inputMode: "tel", maxLength: 20 })}
          {field("primaryContactEmail", "Email", { full: true, type: "email", inputMode: "email", maxLength: 254 })}
          {partner && field("alternateContactPhone", "Other phone", { full: true, type: "tel", inputMode: "tel", maxLength: 20 })}
          {!partner && locations?.length > 0 && <div className="mx-full"><span className="mx-label">Location</span><div className="pf-chips" role="group" aria-label="Location">{locations.map(location => <button key={location.id} type="button" className="pf-chip" aria-pressed={place?.id === location.id} onClick={() => { setDirty(true); setPlace(place?.id === location.id ? null : location); }}>{location.name}</button>)}</div></div>}
          {!partner && <p className="kh-note mx-full pa-next">Next, you invite them by email. They add their own company, tax and bank details.</p>}
        </>}
        {section === "company" && <>
          {field("legalName", "Registered company name", { full: true, maxLength: 200 })}
          {field("registeredAddress", "Address", { full: true })}
          {field("city", "City")}{field("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}
          {field("state", "State")}{field("businessType", "Type of business")}
          {field("gstin", "GSTIN", { full: true, maxLength: 15 })}
          {field("pan", "PAN", { maxLength: 10 })}{field("tan", "TAN", { maxLength: 10 })}
          {field("fssai", "FSSAI", { full: true, inputMode: "numeric" })}
        </>}
        {section === "bank" && <>
          {field("accountHolderName", "Name on the account", { full: true })}
          {field("accountNumber", "Account number", { full: true, inputMode: "numeric", placeholder: partner?.maskedAccountNumber ? `${partner.maskedAccountNumber} (saved)` : "" })}
          {field("bankName", "Bank")}{field("ifsc", "IFSC", { maxLength: 11 })}
          {field("upiId", "UPI ID", { full: true })}
        </>}
      </form>
      {error && <p role="alert" className="iv-alert">{partnerError(error, "That didn't save. Try again.")}</p>}
      {leaving
        ? <footer className="iv-foot" role="alertdialog" aria-label="Leave without saving?"><div><b>Leave without saving?</b></div><button type="button" className="kh-btn kh-danger" onClick={onClose}>Leave</button><button type="button" className="kh-btn" autoFocus onClick={() => setLeaving(false)}>Stay</button></footer>
        : <footer className="iv-foot"><button type="submit" form="partner-form" className="kh-btn kh-go" style={{ flex: 1 }} disabled={saving}>{saving ? "Saving…" : partner ? "Save changes" : "Continue"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
PartnerForm.propTypes = { partner: PropTypes.object, locations: PropTypes.array, saving: PropTypes.bool, error: PropTypes.object, onSave: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
