import PropTypes from "prop-types";
import { BuildingsIcon, CheckCircleIcon, HandshakeIcon, MapPinIcon, SealCheckIcon, StorefrontIcon, UserIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { BUSINESS_TYPES, gstFacts, STATES } from "@/lib/operatorOnboarding";

const ICONS = { SOLE_PROPRIETOR: UserIcon, PARTNERSHIP: UsersThreeIcon, LLP: HandshakeIcon, PRIVATE_LIMITED: BuildingsIcon, OTHER: StorefrontIcon };
const PLACES = Object.values(STATES).sort((a, b) => a.localeCompare(b));

/** Fills in while they type, the way it will read on the agreement. */
function BusinessCard({ form }) {
  const place = [form.city.trim(), form.state].filter(Boolean).join(", "), facts = form.hasGst && gstFacts(form.gstin), licence = form.hasFssai && form.fssai.length === 14;
  return <div className="oj-card" aria-hidden="true"><small>{BUSINESS_TYPES[form.businessType] || "Your business"}</small><b data-empty={!form.legalName.trim() || undefined}>{form.legalName.trim() || "Business name"}</b><p data-empty={!place || undefined}><MapPinIcon weight="fill" />{place || "City, state"}</p>
    <div><span data-on={licence || undefined}><SealCheckIcon weight="fill" />FSSAI{form.hasFssai ? "" : " later"}</span><span data-on={Boolean(facts) || undefined}><SealCheckIcon weight="fill" />{form.hasGst ? "GST" : "No GST"}</span></div></div>;
}
BusinessCard.propTypes = { form: PropTypes.object.isRequired };

const Choice = ({ label, value, yes, no, onChange }) => <div className="oj-two" role="radiogroup" aria-label={label}>{[[true, yes], [false, no]].map(([key, words]) => <button key={words} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}>{words}</button>)}</div>;
Choice.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.bool, yes: PropTypes.string.isRequired, no: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

/** The operator's own business, in three short parts. `field` draws one input with its own message. */
export function BusinessStep({ form, problems, field, set }) {
  const facts = form.hasGst && gstFacts(form.gstin), bad = name => problems[name] && <span className="po-bad" role="alert">{problems[name]}</span>;
  return <>
    <BusinessCard form={form} />
    <section className="oj-part"><h2>Business</h2><div className="po-grid">
      {field("legalName", "Registered business name", { full: true, maxLength: 200, autoComplete: "organization" })}
      <div className="po-full po-field"><span className="po-label" id="oj-type">Business type</span><div className="oj-types" id="po-businessType" tabIndex={-1} role="radiogroup" aria-labelledby="oj-type" data-bad={Boolean(problems.businessType) || undefined}>{Object.entries(BUSINESS_TYPES).map(([key, label]) => { const Icon = ICONS[key]; return <button key={key} type="button" role="radio" aria-checked={form.businessType === key} onClick={() => set("businessType", key)}><Icon weight={form.businessType === key ? "fill" : "duotone"} aria-hidden="true" />{label}</button>; })}</div>{bad("businessType")}</div>
      {field("tradeName", "Name customers know (optional)", { full: true, maxLength: 200, placeholder: "If it's different" })}</div></section>
    <section className="oj-part"><h2>Registered address</h2><div className="po-grid">
      {field("addressLine", "Building and street", { full: true, maxLength: 400, autoComplete: "address-line1" })}
      {field("pincode", "PIN code", { digits: true, maxLength: 6, autoComplete: "postal-code" })}{field("city", "City", { maxLength: 120, autoComplete: "address-level2" })}
      <label className="po-field po-full">State<select id="po-state" value={form.state} aria-invalid={Boolean(problems.state) || undefined} onChange={event => set("state", event.target.value)}><option value="">Choose the state</option>{PLACES.map(name => <option key={name}>{name}</option>)}</select>{bad("state")}</label></div></section>
    <section className="oj-part"><h2>Licences</h2>
      <div className="oj-ask"><b>FSSAI licence</b><Choice label="FSSAI licence" value={form.hasFssai} yes="I have it" no="Not yet" onChange={value => set("hasFssai", value)} />{form.hasFssai ? field("fssai", "FSSAI number", { full: true, digits: true, maxLength: 14, of: 14, good: form.fssai.length === 14 && "Looks right" }) : <p>That&apos;s fine for now. You need one before you open.</p>}</div>
      <div className="oj-ask"><b>GST</b><Choice label="GST" value={form.hasGst} yes="Registered" no="Not registered" onChange={value => set("hasGst", value)} />{form.hasGst ? field("gstin", "GSTIN", { full: true, code: true, maxLength: 15, of: 15, good: facts && [facts.state, `PAN ${facts.pan}`].filter(Boolean).join(", ") }) : <p>You can add it later if you register.</p>}</div></section>
  </>;
}
BusinessStep.propTypes = { form: PropTypes.object.isRequired, problems: PropTypes.object.isRequired, field: PropTypes.func.isRequired, set: PropTypes.func.isRequired };

/** The account their payouts go to. */
export function BankStep({ form, ending, field }) {
  const same = form.accountNumber.length >= 6 && form.accountNumber === form.confirmAccountNumber;
  return <>
    <div className="oj-card is-bank" aria-hidden="true"><small>{form.bankName.trim() || "Your bank"}</small><b className="oj-digits">•••• •••• {form.accountNumber.length >= 6 ? form.accountNumber.slice(-4) : ending || "••••"}</b><p data-empty={!form.accountHolder.trim() || undefined}>{form.accountHolder.trim() || "Name on the account"}</p><div><span data-on={same || undefined}><SealCheckIcon weight="fill" />Numbers match</span><span data-on={form.ifsc.length === 11 || undefined}><SealCheckIcon weight="fill" />IFSC</span></div></div>
    <p>{ending ? <>We have your account ending <b>{ending}</b>. Leave this page empty to keep it.</> : "Your payouts go here. We never ask for a PIN, OTP or card number."}</p>
    <div className="po-grid">
      {field("accountNumber", "Account number", { full: true, digits: true, maxLength: 34 })}
      {field("confirmAccountNumber", "Account number again", { full: true, digits: true, maxLength: 34, good: same && "Both match" })}
      {field("ifsc", "IFSC", { full: true, code: true, maxLength: 11, of: 11, good: form.ifsc.length === 11 && form.bankName })}
      {field("bankName", "Bank", { full: true, maxLength: 160 })}
      {field("accountHolder", "Name on the account", { full: true, maxLength: 160 })}</div>
  </>;
}
BankStep.propTypes = { form: PropTypes.object.isRequired, ending: PropTypes.string, field: PropTypes.func.isRequired };

export const Good = ({ children }) => <span className="oj-good"><CheckCircleIcon weight="fill" aria-hidden="true" />{children}</span>;
Good.propTypes = { children: PropTypes.node };
