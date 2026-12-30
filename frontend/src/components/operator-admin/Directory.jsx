import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CaretRightIcon, MagnifyingGlassIcon, PhoneIcon, PlusIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Choice, Field, Sheet } from "@/components/exclusive/Parts";
import { whatsAppLink } from "@/lib/operatorAdmin";
import { PAID, workspaceError } from "@/lib/operatorWorkspace";
import { accountsOptions, addAccount, OPERATORS_KEY, registerOperator, switchAccount } from "@/services/operating-model-service";
import { Ask, Initial, Ready } from "./Ask";

const ROLES = { ADMIN: "Location admin", OPERATOR_ADMIN: "Operator admin", OPERATOR_STAFF: "Staff" }, placesOf = (places, id) => places.filter(place => place.operatingModel === "OPERATOR_MANAGED" && String(place.operatorId) === String(id));

export function Directory({ operators, places, selected, onSelect, onInvite, onPlace, onSettlements }) {
  const [search, setSearch] = useState(""), [adding, setAdding] = useState(false), words = search.trim().toLowerCase();
  return <Ready query={operators} what="Operators">{rows => {
    const one = rows.find(row => String(row.id) === selected);
    if (one) return <Operator key={one.id} operator={one} places={placesOf(places, one.id)} onBack={() => onSelect(null)} onPlace={onPlace} onSettlements={onSettlements} />;
    const found = rows.filter(row => [row.legalName, row.contactName, row.contactPhone, ...placesOf(places, row.id).map(place => place.name)].some(text => String(text || "").toLowerCase().includes(words)));
    return <section className="fco-stack" aria-label="Operators">
      {rows.length > 4 && <div className="xm-find"><label><MagnifyingGlassIcon weight="bold" aria-hidden="true" /><input type="search" aria-label="Search operators" placeholder="Search by name, phone or food court" value={search} onChange={event => setSearch(event.target.value)} /></label></div>}
      {!rows.length ? <div className="xm-none"><h2>No operators yet</h2><p>Invite one. They sign online, and the food court becomes theirs to run.</p><button type="button" className="fco-btn" data-go onClick={onInvite}><PlusIcon weight="bold" aria-hidden="true" />Invite operator</button></div>
        : !found.length ? <p className="xm-none"><b>No operator matches</b><button type="button" className="xm-link" onClick={() => setSearch("")}>Show all</button></p>
          : <ul className="fco-cards">{found.map(row => { const mine = placesOf(places, row.id); return <li key={row.id}><button type="button" className="fco-row" onClick={() => onSelect(String(row.id))}><Initial name={row.legalName} /><span><b>{row.legalName}</b><small>{[row.contactName, row.contactPhone].filter(Boolean).join(", ") || "No contact details"}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button>
            <p>{mine.length ? mine.map(place => place.name).join(", ") : "No food court yet"}</p></li>; })}</ul>}
      <p className="fco-foot">Already have a signed paper agreement? <button type="button" className="xm-link" onClick={() => setAdding(true)}>Add an operator by hand</button></p>
      {adding && <Register onClose={() => setAdding(false)} />}
    </section>;
  }}</Ready>;
}
const action = PropTypes.func.isRequired;
Directory.propTypes = { operators: PropTypes.object.isRequired, places: PropTypes.array.isRequired, selected: PropTypes.string, onSelect: action, onInvite: action, onPlace: action, onSettlements: action };

function Operator({ operator, places, onBack, onPlace, onSettlements }) {
  const phone = operator.contactPhone;
  return <section className="fco-stack" aria-label={operator.legalName}>
    <button type="button" className="xm-link fco-back" onClick={onBack}><ArrowLeftIcon weight="bold" aria-hidden="true" />All operators</button>
    <div className="fco-card fco-who"><div className="fco-row"><Initial name={operator.legalName} /><span><h2>{operator.legalName}</h2><small>{[operator.contactName, phone].filter(Boolean).join(", ") || "No contact details"}</small></span></div>
      <div className="fco-acts">{phone && <><a className="fco-btn" href={`tel:${phone}`}><PhoneIcon weight="fill" aria-hidden="true" />Call</a><a className="fco-btn" target="_blank" rel="noopener noreferrer" href={whatsAppLink(phone, "")}><WhatsappLogoIcon weight="fill" aria-hidden="true" />WhatsApp</a></>}<button type="button" className="fco-btn" onClick={() => onSettlements(String(operator.id))}>Settlements</button></div></div>
    <h3>Food courts</h3>
    {places.length ? <ul className="fco-cards">{places.map(place => <li key={place.id} data-kind="operator"><button type="button" className="fco-row" onClick={() => onPlace(place.id)}><span><b>{place.name}</b><small>{PAID[place.settlementCycle] || "Payment days not set"}{!place.active && ", turned off"}</small></span><CaretRightIcon weight="bold" aria-hidden="true" /></button></li>)}</ul> : <p className="fco-card">They don&apos;t run a food court now. Choose them in Food courts.</p>}
    <Accounts operator={operator} />
  </section>;
}
Operator.propTypes = { operator: PropTypes.object.isRequired, places: PropTypes.array.isRequired, onBack: action, onPlace: action, onSettlements: action };

function Accounts({ operator }) {
  const client = useQueryClient(), options = accountsOptions(operator.id), accounts = useQuery(options), [adding, setAdding] = useState(false);
  const change = useMutation({ mutationFn: account => switchAccount(operator.id, account.id, !account.active), onSuccess: (_, account) => { toast.success(account.active ? `${account.name} can't sign in now` : `${account.name} can sign in again`); client.invalidateQueries({ queryKey: options.queryKey }); }, onError: error => toast.error(workspaceError(error, "It wasn't changed. Try again.")) });
  return <><div className="fco-head"><h3>Who can sign in</h3><button type="button" className="fco-btn" onClick={() => setAdding(true)}><PlusIcon weight="bold" aria-hidden="true" />Add account</button></div>
    <Ready query={accounts} what="Accounts">{rows => rows.length ? <ul className="fco-cards">{rows.map(row => <li key={row.id} data-paused={!row.active || undefined}><div className="fco-row"><span><b>{row.name}</b><small>{row.phone}, {ROLES[row.role] || "Staff"}</small></span><em data-tone={row.active ? "good" : "off"}>{row.active ? "Active" : "Turned off"}</em></div>
      <div className="fco-acts">{row.active ? <Ask plain label="Turn off" question={`${row.name} won't be able to sign in. Orders and records stay.`} pending={change.isPending} onYes={() => change.mutate(row)} /> : <button type="button" className="xm-link" disabled={change.isPending} onClick={() => change.mutate(row)}>Turn on again</button>}</div></li>)}</ul> : <p className="fco-card">No accounts yet.</p>}</Ready>
    {adding && <AddAccount operator={operator} onDone={() => client.invalidateQueries({ queryKey: options.queryKey })} onClose={() => setAdding(false)} />}</>;
}
Accounts.propTypes = { operator: PropTypes.object.isRequired };

function AddAccount({ operator, onDone, onClose }) {
  const [form, setForm] = useState({ name: "", phone: "", password: "", role: "OPERATOR_ADMIN" }), set = key => event => setForm(old => ({ ...old, [key]: event.target.value }));
  const save = useMutation({ mutationFn: () => addAccount(operator.id, form), onSuccess: () => { toast.success(`${form.name.trim()} can sign in now`); onDone(); onClose(); } });
  return <Sheet title="Add account" note={`For ${operator.legalName}. They change the password when they first sign in.`} onClose={onClose} busy={save.isPending}><form onSubmit={event => { event.preventDefault(); save.mutate(); }}><div className="xm-body">
    <Choice label="What they can do" value={form.role} options={[["OPERATOR_ADMIN", "Operator admin"], ["OPERATOR_STAFF", "Staff"]]} onChange={role => setForm(old => ({ ...old, role }))} />
    <Field label="Name" required maxLength={160} value={form.name} onChange={set("name")} /><Field label="WhatsApp number" required type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} /><Field label="Temporary password" required type="password" autoComplete="new-password" minLength={12} maxLength={72} hint="At least 12 characters" value={form.password} onChange={set("password")} />
    {save.isError && <p role="alert" className="xm-wrong">{workspaceError(save.error, "The account wasn't added. Try again.")}</p>}</div>
    <footer><button type="submit" data-go disabled={save.isPending}>{save.isPending ? "Adding…" : "Add account"}</button></footer></form></Sheet>;
}
AddAccount.propTypes = { operator: PropTypes.object.isRequired, onDone: action, onClose: action };

function Register({ onClose }) {
  const client = useQueryClient(), [form, setForm] = useState({ legalName: "", contactName: "", contactPhone: "" }), set = key => event => setForm(old => ({ ...old, [key]: event.target.value }));
  const save = useMutation({ mutationFn: () => registerOperator(form), onSuccess: () => { toast.success(`${form.legalName.trim()} added`); client.invalidateQueries({ queryKey: OPERATORS_KEY }); onClose(); } });
  return <Sheet title="Add an operator by hand" note="Only for a business you have already checked. Others should get an invitation, so they sign online." onClose={onClose} busy={save.isPending}><form onSubmit={event => { event.preventDefault(); save.mutate(); }}><div className="xm-body">
    <Field label="Legal business name" required maxLength={200} value={form.legalName} onChange={set("legalName")} /><Field label="Contact person" maxLength={160} value={form.contactName} onChange={set("contactName")} /><Field label="Phone" type="tel" inputMode="tel" maxLength={40} value={form.contactPhone} onChange={set("contactPhone")} />
    {save.isError && <p role="alert" className="xm-wrong">{workspaceError(save.error, "The operator wasn't added. Try again.")}</p>}</div>
    <footer><button type="submit" data-go disabled={!form.legalName.trim() || save.isPending}>{save.isPending ? "Adding…" : "Add operator"}</button></footer></form></Sheet>;
}
Register.propTypes = { onClose: action };
