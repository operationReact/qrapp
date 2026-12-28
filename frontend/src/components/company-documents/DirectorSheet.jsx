import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { SignatureIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { documentsError } from "@/lib/companyDocuments";
import { deleteDirector, saveDirector, signWithDirector } from "@/services/company-documents-service";

/** Add or change a director. The signature is cleaned and cut to size on the server. */
export function DirectorSheet({ director, onDone, onClose }) {
  const [name, setName] = useState(director?.name || ""), [title, setTitle] = useState(director?.title || "Director"), [picture, setPicture] = useState(null), [tried, setTried] = useState(false), [removing, setRemoving] = useState(false);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);
  const save = useMutation({ mutationFn: () => saveDirector(director?.id, { name, title, signature: picture?.file }), onSuccess: () => onDone(director ? "Director saved" : null) });
  const remove = useMutation({ mutationFn: () => deleteDirector(director.id), onSuccess: () => onDone("Director removed. Their documents are still here.") });
  const busy = save.isPending || remove.isPending, shown = picture?.url || director?.signature, stops = director?.signs && (picture || name.trim() !== director.name || title.trim() !== director.title);
  const choose = e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) { save.reset(); setPicture({ file, url: URL.createObjectURL(file) }); } };
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form cd-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{director ? "Edit director" : "Add director"}</DialogTitle></header>
      <form id="director-form" className="pf-body" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (name.trim() && title.trim() && !busy) save.mutate(); }}>
        <label className="kh-field mx-full">Name<input type="text" autoComplete="off" maxLength={160} value={name} onChange={e => setName(e.target.value)} />{tried && !name.trim() && <span className="pf-bad">Enter their name.</span>}</label>
        <label className="kh-field mx-full">Role<input type="text" autoComplete="off" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} />{tried && !title.trim() && <span className="pf-bad">Enter their role.</span>}</label>
        <div className="mx-full"><span className="mx-label">Signature</span>
          <label className={`cd-paper is-pick ${shown ? "" : "is-empty"}`}>{shown ? <img src={shown} alt="Their signature" /> : <span><SignatureIcon weight="bold" />Add a picture of it</span>}<input type="file" className="kh-sr" aria-label="Signature picture" accept="image/png,image/jpeg" disabled={busy} onChange={choose} /></label>
          <p className="kh-note">{shown ? "Tap it to change. " : ""}Dark ink on plain white paper, or a PNG with no background.</p></div>
        {stops && <p className="cd-warn mx-full">After this change, choose them again to sign invoices and agreements.</p>}
        {director && !director.signs && <button type="button" className="kh-link cd-remove mx-full" disabled={busy} onClick={() => setRemoving(true)}>Remove this director</button>}
      </form>
      {(save.isError || remove.isError) && <p role="alert" className="iv-alert">{documentsError(save.error || remove.error, "That didn't save. Try again.")}</p>}
      {removing ? <footer className="iv-foot" role="alertdialog" aria-label="Remove this director?"><div><b>Remove {director.name}?</b></div><button type="button" className="kh-btn kh-danger" disabled={busy} onClick={() => remove.mutate()}>{remove.isPending ? "Removing…" : "Remove"}</button><button type="button" className="kh-btn" autoFocus disabled={busy} onClick={() => setRemoving(false)}>Keep</button></footer>
        : <footer className="iv-foot"><button type="submit" form="director-form" className="kh-btn kh-go" disabled={busy}>{save.isPending ? "Saving…" : "Save"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
DirectorSheet.propTypes = { director: PropTypes.object, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

/** Choosing who signs. The director has to have agreed, because their name goes on real papers. */
export function SignerSheet({ director, onDone, onClose }) {
  const [agreed, setAgreed] = useState(false);
  const sign = useMutation({ mutationFn: () => signWithDirector(director.id), onSuccess: () => onDone(`${director.name} now signs invoices and agreements`) });
  return <Dialog open onOpenChange={o => { if (!o && !sign.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx cd-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">Sign with this signature</DialogTitle></header>
      <div className="pf-body cd-signer">
        <div className="cd-paper"><img src={director.signature} alt={`Signature of ${director.name}`} /></div>
        <p className="cd-name"><b>{director.name}</b>{director.title}</p>
        <ul><li><b>Invoices</b>Every invoice you make or download from now on</li><li><b>Partner agreements</b>Every invitation you send from now on. Links already sent don&apos;t change.</li><li><b>Food court operator agreements</b>Every operating agreement you issue in their name from now on</li></ul>
        <label className="cd-agree"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} /><span>{director.name} has agreed to this</span></label>
      </div>
      {sign.isError && <p role="alert" className="iv-alert">{documentsError(sign.error, "It wasn't changed. Try again.")}</p>}
      <footer className="iv-foot"><button type="button" className="kh-btn kh-go" disabled={!agreed || sign.isPending} onClick={() => sign.mutate()}>{sign.isPending ? "Saving…" : "Use this signature"}</button></footer>
    </DialogContent>
  </Dialog>;
}
SignerSheet.propTypes = { director: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
