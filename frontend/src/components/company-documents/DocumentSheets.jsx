import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CameraIcon, DownloadSimpleIcon, FolderOpenIcon, PencilSimpleIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ACCEPT, CATEGORIES, categoryFrom, documentsError, expiry, fileProblem, isPicture, sizeWords, titleFrom } from "@/lib/companyDocuments";
import { todayInIndia } from "@/lib/partnerAdmin";
import { downloadBlob } from "@/lib/partnerReports";
import { addCompanyDocument, changeCompanyDocument, deleteCompanyDocument, getCompanyDocumentFile } from "@/services/company-documents-service";

/** Type, whose it is and when it runs out: the same for a new paper and a saved one. */
function Fields({ value, directors, onChange, tried }) {
  return <>
    <div className="mx-full"><span className="mx-label">Type</span><div className="cd-types" role="group" aria-label="Type">{Object.entries(CATEGORIES).map(([key, { label }]) => <button key={key} type="button" data-kind={key} aria-pressed={value.category === key} onClick={() => onChange({ category: key })}>{label}</button>)}</div>{value.category ? <p className="kh-note">{CATEGORIES[value.category].hint}</p> : tried && <span className="pf-bad">Choose a type.</span>}</div>
    {directors.length > 0 && <div className="mx-full"><span className="mx-label">Belongs to</span><div className="pf-chips" role="group" aria-label="Belongs to">{[{ id: null, name: "Company" }, ...directors].map(({ id, name }) => <button key={id ?? "company"} type="button" className="pf-chip" aria-pressed={value.directorId === id} onClick={() => onChange({ directorId: id })}>{name}</button>)}</div></div>}
    <label className="kh-field mx-full">Valid till (if it runs out)<input type="date" value={value.expiresOn || ""} onChange={e => onChange({ expiresOn: e.target.value || null })} /></label>
  </>;
}
Fields.propTypes = { value: PropTypes.object.isRequired, directors: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired, tried: PropTypes.bool };

export function AddDocuments({ directors, onSaved, onClose }) {
  const [files, setFiles] = useState([]), [shared, setShared] = useState({ category: null, directorId: null, expiresOn: null }), [tried, setTried] = useState(false), [problem, setProblem] = useState("");
  const add = useMutation({ mutationFn: async () => {
    // One at a time: whatever was saved leaves the list, so trying again never adds it twice.
    for (const { id, file, title } of files) {
      await addCompanyDocument({ file, title, ...shared });
      setFiles(current => current.filter(item => item.id !== id)); onSaved();
    }
    return files.length;
  }, onSuccess: count => { toast.success(count === 1 ? "Document saved" : `${count} documents saved`); onClose(); } });
  function choose(e) {
    const chosen = [...e.target.files]; e.target.value = ""; add.reset();
    const bad = chosen.map(fileProblem).find(Boolean); setProblem(bad || "");
    const good = chosen.filter(file => !fileProblem(file)).map(file => ({ id: crypto.randomUUID(), file, title: titleFrom(file.name) }));
    setFiles(current => [...current, ...good]);
    setShared(current => ({ ...current, category: current.category || good.map(({ title }) => categoryFrom(title)).find(Boolean) || null }));
  }
  const ready = files.length > 0 && shared.category && files.every(({ title }) => title.trim());
  return <Dialog open onOpenChange={o => { if (!o && !add.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form cd-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">Add documents</DialogTitle></header>
      <form id="document-form" className="pf-body" noValidate onSubmit={e => { e.preventDefault(); setTried(true); if (ready && !add.isPending) add.mutate(); }}>
        <div className="cd-pick mx-full"><label><FolderOpenIcon weight="duotone" />Choose files<input type="file" multiple className="kh-sr" aria-label="Choose files" accept={ACCEPT} disabled={add.isPending} onChange={choose} /></label><label className="cd-camera"><CameraIcon weight="duotone" />Take a photo<input type="file" className="kh-sr" aria-label="Take a photo" accept="image/*" capture="environment" disabled={add.isPending} onChange={choose} /></label></div>
        {problem && <p role="alert" className="pf-bad mx-full">{problem}</p>}
        {!files.length && <p className="kh-note mx-full">PDF, photo, Word or Excel, up to 15 MB each.{tried && <span className="pf-bad"> Choose a file first.</span>}</p>}
        {files.map(({ id, file, title }) => <div key={id} className="cd-file mx-full"><label className="kh-field">Name<input type="text" autoComplete="off" maxLength={160} placeholder="Such as FSSAI licence" value={title} onChange={e => setFiles(files.map(item => item.id === id ? { ...item, title: e.target.value } : item))} onBlur={e => !shared.category && setShared({ ...shared, category: categoryFrom(e.target.value) })} />{tried && !title.trim() && <span className="pf-bad">Give it a name.</span>}<small>{file.name} · {sizeWords(file.size)}</small></label><button type="button" aria-label={`Remove ${file.name}`} disabled={add.isPending} onClick={() => setFiles(files.filter(item => item.id !== id))}><XIcon weight="bold" /></button></div>)}
        {files.length > 0 && <Fields value={shared} directors={directors} tried={tried} onChange={patch => setShared({ ...shared, ...patch })} />}
      </form>
      {add.isError && <p role="alert" className="iv-alert">{documentsError(add.error, "That didn't save. Try again.")}</p>}
      <footer className="iv-foot"><button type="submit" form="document-form" className="kh-btn kh-go" disabled={add.isPending}>{add.isPending ? `Saving${files.length > 1 ? `, ${files.length} left` : ""}…` : files.length > 1 ? `Save ${files.length} documents` : "Save"}</button></footer>
    </DialogContent>
  </Dialog>;
}
AddDocuments.propTypes = { directors: PropTypes.array.isRequired, onSaved: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };

function Shot({ blob, label }) {
  const image = useRef(null);
  useEffect(() => { const url = URL.createObjectURL(blob); image.current.src = url; return () => URL.revokeObjectURL(url); }, [blob]);
  return <img ref={image} alt={label} />;
}
Shot.propTypes = { blob: PropTypes.object.isRequired, label: PropTypes.string.isRequired };

export function DocumentSheet({ paper, directors, onDone, onClose }) {
  const [form, setForm] = useState(null), [removing, setRemoving] = useState(false);
  const picture = isPicture(paper.contentType), owner = directors.find(({ id }) => id === paper.directorId), ends = expiry(paper.expiresOn, todayInIndia());
  // Never kept after the sheet closes: these are identity cards and bank papers.
  const file = useQuery({ queryKey: ["company-document-file", paper.id], queryFn: () => getCompanyDocumentFile(paper.id), enabled: picture, gcTime: 0, staleTime: Infinity });
  const download = useMutation({ mutationFn: async () => downloadBlob(file.data || await getCompanyDocumentFile(paper.id), paper.fileName, paper.contentType) });
  const save = useMutation({ mutationFn: () => changeCompanyDocument(paper.id, form), onSuccess: () => onDone("Document saved") });
  const remove = useMutation({ mutationFn: () => deleteCompanyDocument(paper.id), onSuccess: () => onDone("Document deleted") });
  const busy = save.isPending || remove.isPending, failed = save.error || remove.error || download.error;
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="kh kh-sheet pf mx mx-form cd-sheet sm:max-w-md" initialFocus={false}>
      <header className="iv-head"><DialogTitle className="kh-title">{form ? "Edit document" : paper.title}</DialogTitle></header>
      {form ? <form id="document-form" className="pf-body" noValidate onSubmit={e => { e.preventDefault(); if (form.title.trim() && !busy) save.mutate(); }}>
        <label className="kh-field mx-full">Name<input type="text" autoComplete="off" maxLength={160} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />{!form.title.trim() && <span className="pf-bad">Give it a name.</span>}</label>
        <Fields value={form} directors={directors} onChange={patch => setForm({ ...form, ...patch })} />
      </form> : <div className="pf-body cd-view">
        {picture && <div className="cd-shot">{file.data ? <Shot blob={file.data} label={paper.title} /> : <span role="status">{file.isError ? <button type="button" className="kh-link" onClick={() => file.refetch()}>It couldn&apos;t be opened. Try again</button> : "Opening…"}</span>}</div>}
        <dl><div><dt>Type</dt><dd>{CATEGORIES[paper.category].label}</dd></div><div><dt>Belongs to</dt><dd>{owner?.name || "Company"}</dd></div>{ends && <div><dt>Validity</dt><dd className={`cd-ends is-${ends.state}`}>{ends.text}</dd></div>}<div><dt>File</dt><dd>{paper.fileName}<small>{sizeWords(paper.size)}, added {new Date(paper.addedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</small></dd></div></dl>
        <div className="cd-tools"><button type="button" className="kh-btn" onClick={() => setForm({ title: paper.title, category: paper.category, directorId: paper.directorId, expiresOn: paper.expiresOn })}><PencilSimpleIcon weight="bold" />Edit</button><button type="button" className="kh-btn kh-danger" onClick={() => setRemoving(true)}><TrashIcon weight="bold" />Delete</button></div>
      </div>}
      {failed && <p role="alert" className="iv-alert">{documentsError(failed, "That didn't work. Try again.")}</p>}
      {removing ? <footer className="iv-foot" role="alertdialog" aria-label="Delete this document?"><div><b>Delete it for good?</b></div><button type="button" className="kh-btn kh-danger" disabled={busy} onClick={() => remove.mutate()}>{remove.isPending ? "Deleting…" : "Delete"}</button><button type="button" className="kh-btn" autoFocus disabled={busy} onClick={() => setRemoving(false)}>Keep</button></footer>
        : form ? <footer className="iv-foot"><button type="button" className="kh-btn" disabled={busy} onClick={() => setForm(null)}>Back</button><button type="submit" form="document-form" className="kh-btn kh-go" disabled={busy}>{save.isPending ? "Saving…" : "Save"}</button></footer>
          : <footer className="iv-foot"><button type="button" className="kh-btn kh-go" disabled={download.isPending} onClick={() => download.mutate()}><DownloadSimpleIcon weight="bold" />{download.isPending ? "Downloading…" : "Download"}</button></footer>}
    </DialogContent>
  </Dialog>;
}
DocumentSheet.propTypes = { paper: PropTypes.object.isRequired, directors: PropTypes.array.isRequired, onDone: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired };
