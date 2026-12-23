import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CaretRightIcon, CopyIcon, EyeIcon, EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getPartnerDisplayName, normalizePartnerPhone } from "@/lib/partnerBranding";
import { partnerError } from "@/lib/partnerAdmin";
import { createPartnerUser, invitePartnerUser, updatePartnerUser } from "@/services/partner-service";

const ROLES = { PARTNER_ADMIN: "Can manage", PARTNER_USER: "Can view" };
const initials = name => (name || "?").trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();

/** Logins for the partner's own team. New passwords live only in memory, in `credentials`. */
export function PartnerPeople({ partner, users, hasLocation, credentials, onCredential, onForget, onGoToLocations }) {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState(null), [asking, setAsking] = useState(null), [adding, setAdding] = useState(false), [search, setSearch] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["partner", partner.id, "users"] }), on = partner.status === "ACTIVE";
  const change = useMutation({
    gcTime: 0,
    mutationFn: ({ kind, user }) => kind === "reset" ? invitePartnerUser(partner.id, user.userId) : updatePartnerUser(partner.id, user.userId, { active: !user.active }),
    onSuccess: (saved, { kind, user }) => {
      setAsking(null);
      if (kind === "reset") onCredential(saved); else { if (user.active) onForget(user.phone); toast.success(user.active ? "Access turned off" : "Access turned on"); }
      refresh();
    },
  });
  const ask = kind => { change.reset(); setAsking(kind); };
  const shown = users.filter(user => `${user.name || ""} ${user.phone || ""}`.toLowerCase().includes(search.trim().toLowerCase()));

  return <>
    {!hasLocation ? <p className="kh-empty"><b>Assign a location first</b>People need a location to sign in to.<br /><button type="button" className="kh-link" onClick={onGoToLocations}>Go to locations</button></p>
      : on && <button type="button" className="kh-btn pa-add" onClick={() => setAdding(true)}><PlusIcon weight="bold" />Add a person</button>}
    {users.length > 6 && <input type="search" className="pa-find" aria-label="Search people" placeholder="Name or phone" value={search} onChange={e => setSearch(e.target.value)} />}
    {hasLocation && !users.length && <p className="kh-note">Nobody at this partner can sign in yet.</p>}
    {users.length > 0 && !shown.length && <p className="kh-note">No one matches that.</p>}
    {shown.length > 0 && <ul className="as-cards">{shown.map(user => {
      const active = Boolean(user.active) && user.userActive !== false, open = opened === user.id, saved = active && on && credentials[normalizePartnerPhone(user.phone)];
      return <li key={user.id}>
        <button type="button" className="kh-row as-wrap" aria-expanded={open} onClick={() => { setAsking(null); setOpened(open ? null : user.id); }}><span className="kh-mark">{initials(user.name)}</span><span className="kh-main"><span className="kh-name">{user.name || "No name"}</span><span className="kh-sub">{user.phone}, {(ROLES[user.role] || "no role").toLowerCase()}</span></span>{!active && <span className="as-tag">Off</span>}<CaretRightIcon weight="bold" /></button>
        {saved && <div className="pa-open"><Login key={saved.temporaryPassword} data={saved} /></div>}
        {open && <div className="pa-open">
          {asking ? <><p className="kh-note">{asking === "reset" ? "Their old password stops working. You'll get a new one to send them." : active ? "They won't be able to sign in until you turn it back on." : "They'll be able to sign in again."}</p>
            {change.isError && <p role="alert" className="kh-error">{partnerError(change.error, "That didn't work. Try again.")}</p>}
            <div className="iv-duo"><button type="button" className="kh-btn" disabled={change.isPending} onClick={() => setAsking(null)}>Cancel</button><button type="button" className={`kh-btn ${asking === "access" && active ? "kh-danger" : "kh-go"}`} disabled={change.isPending} onClick={() => change.mutate({ kind: asking, user })}>{change.isPending ? "Saving…" : asking === "reset" ? "Make new password" : active ? "Turn off access" : "Turn on access"}</button></div></>
            : <div className="iv-duo">{active && on && <button type="button" className="kh-btn" onClick={() => ask("reset")}>New password</button>}<button type="button" className={`kh-btn ${user.active ? "kh-danger" : ""}`} onClick={() => ask("access")}>{user.active ? "Turn off access" : "Turn on access"}</button></div>}
        </div>}
      </li>; })}</ul>}
    {adding && <AddPerson partner={partner} onClose={() => setAdding(false)} onDone={data => { setAdding(false); setSearch(""); onCredential(data); refresh(); toast.success("Login created. Send them the password now."); }} />}
  </>;
}
PartnerPeople.propTypes = { partner: PropTypes.object.isRequired, users: PropTypes.array.isRequired, hasLocation: PropTypes.bool, credentials: PropTypes.object.isRequired, onCredential: PropTypes.func.isRequired, onForget: PropTypes.func.isRequired, onGoToLocations: PropTypes.func.isRequired };

function Login({ data }) {
  const [visible, setVisible] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(`Phone: ${data.phone}\nPassword: ${data.temporaryPassword}`); toast.success("Copied"); } catch { setVisible(true); toast.error("Couldn't copy. Select the password and copy it."); } };
  return <div className="pa-login"><div><small>New password</small><code>{visible ? data.temporaryPassword : "••••••••••••"}</code></div>
    <button type="button" className="kh-btn" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeSlashIcon /> : <EyeIcon />}</button><button type="button" className="kh-btn" onClick={copy}><CopyIcon />Copy login</button>
    <p className="kh-note">Send it now. It disappears when you leave this page.</p></div>;
}
Login.propTypes = { data: PropTypes.object.isRequired };

function AddPerson({ partner, onDone, onClose }) {
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [role, setRole] = useState("PARTNER_USER"), [tried, setTried] = useState(false);
  const number = normalizePartnerPhone(phone);
  const save = useMutation({ gcTime: 0, mutationFn: () => createPartnerUser(partner.id, { name: name.trim(), phone: number, role }), onSuccess: onDone });
  return <Dialog open onOpenChange={o => { if (!o && !save.isPending) onClose(); }}><DialogContent className="kh kh-sheet mx mx-sheet sm:max-w-md">
    <DialogTitle className="kh-title">Add a person</DialogTitle>
    <form className="pa-form" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (name.trim() && number && !save.isPending) save.mutate(); }}>
      <label className="kh-field">Name<input type="text" autoComplete="off" maxLength={160} value={name} onChange={e => setName(e.target.value)} />{tried && !name.trim() && <span className="pf-bad">Enter their name.</span>}</label>
      <label className="kh-field">WhatsApp number<input type="tel" inputMode="tel" autoComplete="off" maxLength={22} placeholder="98765 43210" value={phone} onChange={e => setPhone(e.target.value)} />{tried && !number && <span className="pf-bad">Enter a valid Indian mobile number.</span>}</label>
      <div className="pf-seg" role="group" aria-label="What they can do">{Object.entries(ROLES).reverse().map(([key, label]) => <button key={key} type="button" aria-pressed={role === key} onClick={() => setRole(key)}>{label}</button>)}</div>
      <p className="kh-note">We make a password for {getPartnerDisplayName(partner)}&apos;s portal. You copy it and send it to them.</p>
      {save.isError && <p role="alert" className="kh-error">{partnerError(save.error, "The login wasn't created. Try again.")}</p>}
      <button type="submit" className="kh-btn kh-go pa-wide" disabled={save.isPending}>{save.isPending ? "Creating…" : "Create login"}</button>
    </form>
  </DialogContent></Dialog>;
}
AddPerson.propTypes = { partner: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
