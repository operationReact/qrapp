import PropTypes from "prop-types";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, CaretLeftIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { createCuratedHallPhoto, getWallStats, runHallPhotoAction, updateAdminHallPhoto } from "@/services/hall-of-happiness-service";
import { readyPhoto } from "@/lib/photoResize";
import { stepsUp, wallChanges } from "@/lib/wallAdmin";
import { KindPicker } from "./WallStudio";

const MOST = 5;

/** One party on the wall: how it is doing, its words, and where it shows. */
export default function WallEditor({ party, location, canGlobal, onClose }) {
  const client = useQueryClient(), stats = useQuery({ queryKey: ["admin", "hall-of-happiness", "stats", party.postId], queryFn: () => getWallStats([party.postId]) }), loved = Array.isArray(stats.data) ? stats.data[0] : null;
  const start = { title: party.title, words: party.words, kind: party.kind, up: party.state === "up", front: party.front, everywhere: party.everywhere, locationId: party.locationId ?? location?.id ?? null };
  const [form, setForm] = useState(start), [at, setAt] = useState(0), [asking, setAsking] = useState(null), set = (change) => setForm((f) => ({ ...f, ...change }));
  const photo = party.photos[Math.min(at, party.photos.length - 1)], changes = wallChanges(party, form), moved = form.up !== start.up, dirty = changes.length > 0 || moved;
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["admin", "hall-of-happiness"] }), client.invalidateQueries({ queryKey: ["hall-of-happiness"] })]);
  const failed = (error) => { refresh(); const said = error?.response?.data?.message || ""; toast.error(said.includes(" ") ? said : "That didn’t save. Please try again."); };
  const save = useMutation({
    mutationFn: async () => {
      for (const { id, change } of changes) await updateAdminHallPhoto(id, change);
      if (!moved) return;
      const live = party.photos.filter((one) => party.state === "declined" || one.status !== "REJECTED");
      for (const one of live) for (const step of form.up ? stepsUp(one.status) : one.status === "PUBLISHED" ? ["unpublish"] : []) await runHallPhotoAction(one.id, step);
    },
    onSuccess: async () => { await refresh(); toast.success("Saved."); onClose(); }, onError: failed,
  });
  const add = useMutation({
    mutationFn: async (chosen) => createCuratedHallPhoto({ file: await readyPhoto(chosen), caption: party.title, description: party.words, eventLabel: party.kind, global: party.everywhere, locationId: party.everywhere ? undefined : party.locationId, publish: party.state === "up", permissionConfirmed: true, joins: party.postId }),
    onSuccess: async () => { await refresh(); setAt(party.photos.length); toast.success("Photo added."); }, onError: failed,
  });
  const remove = useMutation({ mutationFn: async (list) => { for (const one of list) await runHallPhotoAction(one.id, "remove"); return list.length === party.photos.length; }, onSuccess: async (all) => { await refresh(); setAt(0); toast.success(all ? "Deleted." : "Photo deleted."); if (all) onClose(); }, onError: failed });
  const busy = save.isPending || add.isPending || remove.isPending, blocked = form.up && !party.agreed;
  const ask = { all: { title: "Delete this party for good?", text: "Its photos and loves are gone for everyone. To hide it for now, switch off “Show it on the wall”.", label: "Delete for good", list: party.photos }, one: { title: "Delete this photo?", text: "The rest of the party stays.", label: "Delete photo", list: [photo] } }[asking];
  const place = !form.everywhere && form.locationId == null;
  const switches = [["up", "Show it on the wall"], ["front", "Keep it at the front"], ...(party.curated && canGlobal ? [["everywhere", "Show it at every location"]] : [])];
  return <main className="wa wa-editor" data-testid="wall-editor">
    <div className="wa-hero" data-down={!form.up || undefined}><img src={photo.imageUrl || photo.thumbnailUrl} alt={`${party.title || "Party"}, photo ${at + 1}`} />
      <button type="button" aria-label="Back to the wall" onClick={onClose}><CaretLeftIcon size={20} weight="bold" /></button><span>{form.up ? "On the wall" : party.state === "declined" ? "Declined" : "Not on the wall"}</span>
      <div role="group" aria-label="Photos">{party.photos.length > 1 && party.photos.map((one, i) => <button key={one.id} type="button" aria-pressed={i === at} aria-label={`Photo ${i + 1}`} onClick={() => setAt(i)}><img src={one.thumbnailUrl} alt="" /></button>)}
        {party.curated && party.photos.length < MOST && <button type="button" aria-label="Add a photo" disabled={busy} onClick={() => setAsking("add")}><CameraIcon size={25} weight="fill" /></button>}</div></div>
    <form className="wa-form" onSubmit={(event) => { event.preventDefault(); if (dirty) save.mutate(); }}>
      <div className="wa-words"><input aria-label="Party name" placeholder="Name this party" className="cl-display" maxLength={60} value={form.title} onChange={(event) => set({ title: event.target.value })} /><input aria-label="A few words" placeholder="Say something about it" maxLength={party.curated ? 240 : 200} value={form.words} onChange={(event) => set({ words: event.target.value })} /></div>
      <p className="wa-by">{party.by}{party.place && `, ${party.place}`}</p>
      <dl className="wa-stats"><div><dt>loved it</dt><dd className="cl-display">{loved?.loved ?? "—"}</dd></div><div><dt>saw it</dt><dd className="cl-display">{loved?.saw ?? "—"}</dd></div><div><dt>booked it too</dt><dd className="cl-display">{loved?.booked ?? "—"}</dd></div></dl>
      {party.curated && <KindPicker value={form.kind} onPick={(kind) => set({ kind })} />}
      <div className="wa-switches">{switches.map(([key, label]) => <label key={key}>{label}<input type="checkbox" role="switch" checked={form[key]} onChange={(event) => set({ [key]: event.target.checked })} /><i aria-hidden="true" /></label>)}</div>
      {blocked && <p className="wa-error" role="alert">The customer took back their permission, so this can’t go up.</p>}{place && <p className="wa-error" role="alert">Choose a location in the menu first, or keep it at every location.</p>}
      <button type="submit" className="wa-gold" disabled={!dirty || !form.title.trim() && party.curated || busy || blocked || place}>{save.isPending ? "Saving…" : dirty ? "Save changes" : "Nothing changed yet"}</button>
      <div className="wa-ends">{party.photos.length > 1 && <button type="button" className="wa-quiet" disabled={busy} onClick={() => setAsking("one")}>Delete photo {at + 1}</button>}<button type="button" className="wa-quiet" data-bad disabled={busy} onClick={() => setAsking("all")}>Delete for good</button></div>
    </form>
    <AlertDialog open={Boolean(asking)} onOpenChange={(open) => { if (!open) setAsking(null); }}><AlertDialogContent size="sm">
      <AlertDialogHeader><AlertDialogTitle>{ask?.title || "Did everyone in the photo say yes?"}</AlertDialogTitle><AlertDialogDescription>{ask?.text || "For children, their parents must say yes."}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Go back</AlertDialogCancel>{ask ? <AlertDialogAction onClick={() => { remove.mutate(ask.list); setAsking(null); }}>{ask.label}</AlertDialogAction> : <label className="wa-file">Yes, add photo<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; setAsking(null); if (file) add.mutate(file); }} /></label>}</AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </main>;
}
WallEditor.propTypes = { party: PropTypes.object.isRequired, location: PropTypes.object, canGlobal: PropTypes.bool, onClose: PropTypes.func.isRequired };
