import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { uploadHallPhotosForOrder } from "@/services/hall-of-happiness-service";
import { partyMenusOptions } from "@/services/wall-service";
import { readyPhoto } from "@/lib/photoResize";
import { kindOf, rupees } from "@/lib/wall";
import "@/styles/wall.css";

const MOST = 5, TERMS_VERSION = "hall-of-happiness-v1";

/** Puts a finished party on the wall: photos, a name, a few words, and whether to show the menu and price. */
export default function ShareParty({ order, open, onOpenChange }) {
  const client = useQueryClient(), reward = Number(useQuery(partyMenusOptions).data?.reward || 0);
  const [files, setFiles] = useState([]), [title, setTitle] = useState(""), [words, setWords] = useState(""), [showMenu, setShowMenu] = useState(true), [agreed, setAgreed] = useState(false), [reading, setReading] = useState(false), [progress, setProgress] = useState(0);
  const previews = useMemo(() => files.map(file => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);
  const send = useMutation({
    mutationFn: () => uploadHallPhotosForOrder({ orderId: order.id, photos: files.map(file => ({ file, caption: words.trim() || title.trim() })), consent: agreed, termsVersion: TERMS_VERSION, title: title.trim(), showMenu, onUploadProgress: event => { if (event.total) setProgress(Math.round(event.loaded / event.total * 100)); } }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ["hall-of-happiness"] }); setFiles([]); setAgreed(false); onOpenChange(false); toast.success("Sent. Your party goes on the wall once our team has checked it."); },
    onSettled: () => setProgress(0),
  });
  const pick = async event => {
    const chosen = Array.from(event.target.files || []), room = MOST - files.length; event.target.value = "";
    if (chosen.length > room) toast.info(`A party can have ${MOST} photos, so only the first ones were added.`);
    setReading(true);
    const ready = await Promise.allSettled(chosen.slice(0, room).map(readyPhoto)); setReading(false);
    if (ready.some(r => r.status === "rejected")) toast.error("Some files couldn't be read as photos. Please try others.");
    setFiles(now => [...now, ...ready.filter(r => r.status === "fulfilled").map(r => r.value)].slice(0, MOST));
  };
  const missing = !files.length ? "Add at least one photo." : !title.trim() ? "Give your party a name." : !agreed ? "Tick that everyone agreed." : "";
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="wl-dialog wl-share" data-testid="share-party">
    <div className="wl-share-body"><DialogTitle>Get on the wall</DialogTitle><DialogDescription>{kindOf(order.eventType || "Other").label === "Other" ? "Your party" : `Your ${kindOf(order.eventType).label.toLowerCase()} party`}{order.eventDateTime ? `, ${new Date(order.eventDateTime).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}` : ""}</DialogDescription>
      <div className="wl-pick">{previews.map((url, i) => <figure key={url}><img src={url} alt={`Photo ${i + 1}`} />{i === 0 && <figcaption>Cover</figcaption>}<button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setFiles(now => now.filter((_, at) => at !== i))}><XIcon size={14} weight="bold" /></button></figure>)}
        {files.length < MOST && <label><PlusIcon size={24} aria-hidden="true" /><span>{reading ? "Adding…" : "Add photos"}</span><input type="file" accept="image/*" multiple onChange={pick} disabled={reading} /></label>}</div>
      <label className="wl-field">Name your party<input value={title} maxLength={60} placeholder="Rohan turns 30" onChange={event => setTitle(event.target.value)} /></label>
      <label className="wl-field">Say something<textarea rows={2} value={words} maxLength={200} placeholder="The best part of the day" onChange={event => setWords(event.target.value)} /></label>
      <div className="wl-checks"><label><span><b>Show our menu and price</b><small>So others can book the same party</small></span><input type="checkbox" checked={showMenu} onChange={event => setShowMenu(event.target.checked)} /></label>
        <label><span><b>Everyone in the photos agreed</b><small>For children, their parents agreed. Bro &amp; Bro may show these photos under its <Link to="/terms-and-conditions" target="_blank">terms</Link>.</small></span><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /></label></div>
      {reward > 0 && <p className="wl-reward"><strong>{rupees(reward)}</strong><span><b>for you, each time it brings a party</b>Added to your wallet after their party is done.</span></p>}
      {send.isError && <p className="pp-error" role="alert">{send.error?.response?.data?.message || "Your photos didn't go through. Please try again."}</p>}</div>
    <div className="wl-send"><button type="button" className="wl-main" disabled={Boolean(missing) || send.isPending} onClick={() => send.mutate()}>{send.isPending ? `Sending${progress ? ` ${progress}%` : "…"}` : "Send for approval"}</button><p>{missing || "Our team checks every photo before it goes up."}</p></div>
  </DialogContent></Dialog>;
}
ShareParty.propTypes = { order: PropTypes.object.isRequired, open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired };
