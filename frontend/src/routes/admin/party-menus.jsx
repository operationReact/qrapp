import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { adminPartyMenus, deletePartyMenu, savePartyMenu, saveWallReward } from "@/services/wall-service";
import { getPartyPhones, savePartyPhones } from "@/services/party-order-service";
import { phonesReady, spaced, tenDigits } from "@/lib/partyPhones";
import { rupees } from "@/lib/wall";
import "@/styles/party-admin.css";

export const Route = createFileRoute("/admin/party-menus")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><PartyMenus /></RoleGuard> });
const KEY = ["admin", "party-menus"], message = (error, fallback) => error?.response?.data?.message || fallback;

function PartyMenus() {
  const client = useQueryClient(), query = useQuery({ queryKey: KEY, queryFn: adminPartyMenus }), [adding, setAdding] = useState(null);
  const saved = menus => { client.setQueryData(KEY, old => ({ ...old, menus })); client.invalidateQueries({ queryKey: ["party-menus"] }); };
  const all = query.data?.menus || [], live = all.filter(m => m.kind === "MENU" && m.active).length;
  return <main className="pa" data-testid="party-menus">
    <header><h1>Party Menus &amp; Prices</h1><p>What customers see when they book a party.</p></header>
    <Phones />
    {query.isPending ? <p role="status">Loading menus…</p> : query.isError ? <p role="alert">Menus could not be loaded. <button type="button" className="pa-link" onClick={() => query.refetch()}>Try again</button></p> : <>
      {live === 0 && <p className="pa-note"><b>No menu is on.</b> Check each price and switch it on. Until then, customers choose dishes and you send them a price.</p>}
      {[["MENU", "Menus", "Price per guest"], ["EXTRA", "Extras", "One price per party"]].map(([kind, title, note]) => <section key={kind}><div className="pa-head"><div><h2>{title}</h2><p>{note}</p></div><button type="button" onClick={() => setAdding(kind)}><PlusIcon size={16} weight="bold" /> Add</button></div>
        {all.filter(m => m.kind === kind).map(m => <Item key={m.id} item={m} onSaved={saved} />)}
        {adding === kind && <Item item={{ id: null, kind, name: "", dishes: "", price: "", active: false, sortOrder: 99 }} onSaved={menus => { setAdding(null); saved(menus); }} onCancel={() => setAdding(null)} />}</section>)}
      <Reward key={query.data.reward} saved={Number(query.data.reward)} onSaved={reward => { client.setQueryData(KEY, old => ({ ...old, reward })); client.invalidateQueries({ queryKey: ["party-menus"] }); }} /></>}
  </main>;
}

function Phones() {
  const query = useQuery({ queryKey: ["party-phones"], queryFn: getPartyPhones });
  if (query.isPending) return null;
  if (query.isError) return <p role="alert">Phone numbers could not be loaded. <button type="button" className="pa-link" onClick={() => query.refetch()}>Try again</button></p>;
  return <PhoneForm key={query.data.join()} saved={query.data} />;
}

function PhoneForm({ saved }) {
  const client = useQueryClient(), [text, setText] = useState([0, 1].map(i => (saved[i] ? spaced(saved[i]) : "")));
  const typed = text.map(tenDigits).filter(Boolean), changed = typed.join() !== saved.join(), ready = phonesReady(...text);
  const save = useMutation({ mutationFn: () => savePartyPhones(typed), onSuccess: phones => { client.setQueryData(["party-phones"], phones); toast.success("Saved."); }, onError: error => toast.error(message(error, "It wasn't saved. Please try again.")) });
  return <section className="pa-reward pa-phones"><h2>Phone numbers</h2><p>Customers can call these about their party.</p>
    <form onSubmit={event => { event.preventDefault(); if (ready && changed) save.mutate(); }}>{["First number", "Second number (optional)"].map((label, i) => <label key={label}>{label}<input type="tel" inputMode="tel" autoComplete="off" maxLength={18} placeholder="10 digits" value={text[i]} onChange={event => setText(text.map((old, at) => (at === i ? event.target.value : old)))} /></label>)}
      <button type="submit" className="pa-save" disabled={!ready || !changed || save.isPending}>{save.isPending ? "Saving…" : "Save"}</button></form></section>;
}
PhoneForm.propTypes = { saved: PropTypes.arrayOf(PropTypes.string).isRequired };

function Item({ item, onSaved, onCancel }) {
  const [form, setForm] = useState(() => ({ ...item, price: item.price === "" ? "" : String(Number(item.price)) })), [sure, setSure] = useState(false), menu = item.kind === "MENU";
  const save = useMutation({ mutationFn: change => savePartyMenu({ ...form, ...change, price: Number({ ...form, ...change }.price) }), onSuccess: (menus, change) => { setForm(f => ({ ...f, ...change })); onSaved(menus); toast.success("Saved."); }, onError: error => toast.error(message(error, "It wasn't saved. Please try again.")) });
  const remove = useMutation({ mutationFn: () => deletePartyMenu(item.id), onSuccess: onSaved, onError: error => toast.error(message(error, "It wasn't deleted. Please try again.")) });
  const changed = !item.id || form.name !== item.name || form.dishes !== item.dishes || Number(form.price) !== Number(item.price), ready = form.name.trim() && Number(form.price) > 0 && (!menu || form.dishes.trim());
  return <form className="pa-item" data-on={form.active} onSubmit={event => { event.preventDefault(); if (ready) save.mutate({}); }}>
    <div className="pa-row"><label className="pa-name">Name<input value={form.name} maxLength={80} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label className="pa-price">{menu ? "₹ a guest" : "₹ in all"}<input inputMode="decimal" value={form.price} onChange={event => setForm({ ...form, price: event.target.value.replace(/[^0-9.]/g, "") })} /></label></div>
    {menu && <label>Dishes, with commas<textarea rows={2} maxLength={500} value={form.dishes} onChange={event => setForm({ ...form, dishes: event.target.value })} /></label>}
    <div className="pa-foot">{item.id && <label className="pa-switch"><input type="checkbox" role="switch" checked={form.active} disabled={save.isPending || !ready} onChange={event => save.mutate({ active: event.target.checked })} /><span>{form.active ? "On" : "Off"}</span></label>}
      {menu && Number(form.price) > 0 && <small>40 guests: {rupees(Number(form.price) * 40)}</small>}
      <span className="pa-buttons">{onCancel && <button type="button" onClick={onCancel}>Cancel</button>}{changed && <button type="submit" className="pa-save" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>}
        {item.id && !changed && (sure ? <><button type="button" onClick={() => setSure(false)}>Keep</button><button type="button" className="pa-save" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button></> : <button type="button" className="pa-icon" aria-label={`Delete ${item.name}`} onClick={() => setSure(true)}><TrashIcon size={19} /></button>)}</span></div>
  </form>;
}
Item.propTypes = { item: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired, onCancel: PropTypes.func };

function Reward({ saved, onSaved }) {
  const [text, setText] = useState(String(saved)), amount = Number(text || 0);
  const save = useMutation({ mutationFn: () => saveWallReward(amount), onSuccess: result => { onSaved(result.amount); toast.success("Saved."); }, onError: error => toast.error(message(error, "It wasn't saved. Please try again.")) });
  return <section className="pa-reward"><h2>Reward for hosts</h2><p>Wallet money for a host when their photos on the Wall of Happiness bring a party. You approve each payment in Wall Results. ₹0 switches it off.</p>
    <form onSubmit={event => { event.preventDefault(); save.mutate(); }}><label>₹ for each party<input inputMode="numeric" value={text} onChange={event => setText(event.target.value.replace(/\D/g, "").slice(0, 5))} /></label><button type="submit" className="pa-save" disabled={amount === saved || save.isPending}>Save</button></form></section>;
}
Reward.propTypes = { saved: PropTypes.number.isRequired, onSaved: PropTypes.func.isRequired };
