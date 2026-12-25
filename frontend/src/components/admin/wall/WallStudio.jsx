import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CheckIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Confetti } from "@/components/party/Celebration";
import { createCuratedHallPhoto } from "@/services/hall-of-happiness-service";
import { readyPhoto } from "@/lib/photoResize";
import { PARTY_KINDS } from "@/lib/wall";
import { sceneOf } from "@/lib/celebrations";

const MOST = 5;

/** Add a party the team cooked for: the print on top is what customers will see. */
export default function WallStudio({ location, canGlobal, onClose }) {
  const client = useQueryClient(), needsPlace = !location;
  const [files, setFiles] = useState([]), [form, setForm] = useState({ kind: "Birthday", title: "", words: "", everywhere: needsPlace, agreed: false });
  const [front, setFront] = useState(0), [reading, setReading] = useState(false), [sent, setSent] = useState([]), [hung, setHung] = useState(false);
  const set = (change) => setForm((f) => ({ ...f, ...change })), started = sent.length > 0;
  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const pick = async (event) => {
    const chosen = Array.from(event.target.files || []), room = MOST - files.length; event.target.value = "";
    if (chosen.length > room) toast.info(`A party can have ${MOST} photos, so only the first ones were added.`);
    setReading(true);
    const ready = await Promise.allSettled(chosen.slice(0, room).map(readyPhoto)); setReading(false);
    if (ready.some((one) => one.status === "rejected")) toast.error("Some files couldn’t be read as photos. Please try others.");
    setFiles((now) => [...now, ...ready.filter((one) => one.status === "fulfilled").map((one) => one.value)]); set({ agreed: false });
  };
  // The front photo goes first, because the party is known by it. After a failure it carries on where it stopped.
  const save = useMutation({
    mutationFn: async (publish) => {
      const order = [files[front], ...files.filter((_, i) => i !== front)], done = [...sent];
      for (const file of order.slice(done.length)) {
        const photo = await createCuratedHallPhoto({ file, caption: form.title.trim(), description: form.words.trim(), eventLabel: form.kind, global: form.everywhere, locationId: form.everywhere ? undefined : location.id, publish, permissionConfirmed: form.agreed, joins: done[0] });
        done.push(photo.id); setSent([...done]);
      }
      return publish;
    },
    onSuccess: (publish) => {
      client.invalidateQueries({ queryKey: ["admin", "hall-of-happiness"] }); client.invalidateQueries({ queryKey: ["hall-of-happiness"] });
      if (!publish) { toast.success("Kept for later. You’ll find it under Not on the wall."); onClose(); return; }
      setHung(true);
    },
  });
  const missing = !files.length ? "Add a photo first" : !form.title.trim() ? "Give the party a name" : !form.agreed ? "Tick that everyone said yes" : "", busy = save.isPending;
  return <main className="wa wa-studio" data-testid="wall-studio" data-hung={hung || undefined}>
    <div className="wa-stage"><div className="wa-stage-top"><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><XIcon size={20} weight="bold" /></button><h1>{hung ? "It’s on the wall!" : "Add to the wall"}</h1></div><span className="wa-line" aria-hidden="true" />
      <div className="wa-print" data-big key={hung ? "hung" : "making"}><span className="wa-photo" data-event={sceneOf(form.kind)}>{previews[front] ? <img key={previews[front]} src={previews[front]} alt="The front photo" /> : <label className="wa-first"><CameraIcon size={44} weight="fill" aria-hidden="true" /><b>{reading ? "Adding…" : "Add photos"}</b><input type="file" accept="image/*" multiple onChange={pick} disabled={reading} /></label>}{files.length > 1 && <small>{front + 1} of {files.length}</small>}</span>
        <strong className="cl-display">{form.title.trim() || "Name this party"}</strong><p>{form.words.trim() || "Say something about it"}</p></div>
      {hung && <Confetti count={56} reach={150} />}</div>
    {hung ? <div className="wa-form wa-done" role="status"><p>{form.everywhere ? "Customers at every location" : `Customers at ${location.name}`} can see it now.</p><button type="button" className="wa-gold" onClick={onClose}>Back to the wall</button></div>
      : <form className="wa-form" onSubmit={(event) => { event.preventDefault(); if (!missing) save.mutate(true); }}>
        {files.length > 0 && <div className="wa-thumbs" role="group" aria-label="Photos, tap one to put it in front">{previews.map((url, i) => <button key={url} type="button" aria-pressed={i === front} aria-label={`Photo ${i + 1}`} disabled={started} onClick={() => setFront(i)}><img src={url} alt="" /></button>)}
          {files.length < MOST && !started && <label aria-label="Add photos"><CameraIcon size={26} weight="fill" aria-hidden="true" /><input type="file" accept="image/*" multiple onChange={pick} disabled={reading} /></label>}</div>}
        {files.length > 0 && !started && <button type="button" className="wa-remove" onClick={() => { setFiles(files.filter((_, i) => i !== front)); setFront(0); }}><TrashIcon size={18} aria-hidden="true" />Remove photo {front + 1}</button>}
        <div className="wa-words"><input aria-label="Name this party" placeholder="Name this party" className="cl-display" maxLength={60} value={form.title} disabled={started} onChange={(event) => set({ title: event.target.value })} /><input aria-label="Say something about it" placeholder="Say something about it" maxLength={240} value={form.words} disabled={started} onChange={(event) => set({ words: event.target.value })} /></div>
        <KindPicker value={form.kind} disabled={started} onPick={(kind) => set({ kind })} />
        {canGlobal && <fieldset disabled={started}><legend>Who sees it?</legend><div className="wa-two">{!needsPlace && <button type="button" aria-pressed={!form.everywhere} onClick={() => set({ everywhere: false })}>{location.name}</button>}<button type="button" aria-pressed={form.everywhere} onClick={() => set({ everywhere: true })}>Every location</button></div></fieldset>}
        <label className="wa-agree"><input type="checkbox" checked={form.agreed} disabled={started} onChange={(event) => set({ agreed: event.target.checked })} /><i aria-hidden="true"><CheckIcon size={18} weight="bold" /></i><span><b>Everyone in the photos said yes</b>For children, their parents said yes</span></label>
        {save.isError && <p className="wa-error" role="alert">{sent.length ? `${sent.length} of ${files.length} photos are saved. ` : ""}{save.error?.response?.data?.message && /[ ]/.test(save.error.response.data.message) ? save.error.response.data.message : "The rest didn’t go through."} Tap again to carry on.</p>}
        <button type="submit" className="wa-gold" disabled={Boolean(missing) || busy || reading}>{busy ? `Hanging photo ${Math.min(sent.length + 1, files.length)} of ${files.length}…` : missing || "Hang it on the wall"}</button>
        {!started && <button type="button" className="wa-quiet" disabled={Boolean(missing) || busy} onClick={() => save.mutate(false)}>Keep it for later</button>}
      </form>}
  </main>;
}
WallStudio.propTypes = { location: PropTypes.object, canGlobal: PropTypes.bool, onClose: PropTypes.func.isRequired };

export function KindPicker({ value, onPick, disabled }) {
  return <fieldset disabled={disabled}><legend>What was it?</legend><div className="wa-kinds">{PARTY_KINDS.map((kind) => <button key={kind.value} type="button" data-event={sceneOf(kind.value)} aria-pressed={value === kind.value} onClick={() => onPick(kind.value)}>{kind.label}</button>)}</div></fieldset>;
}
KindPicker.propTypes = { value: PropTypes.string, onPick: PropTypes.func.isRequired, disabled: PropTypes.bool };
