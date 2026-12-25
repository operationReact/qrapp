import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { CaretLeftIcon, CaretRightIcon, DotsThreeIcon, HeartIcon, PaperPlaneTiltIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import PhotoSafetyActions from "@/components/hall-of-happiness/PhotoSafetyActions";
import { useAuth } from "@/context/AuthContext";
import { lovePost, seenPosts } from "@/services/wall-service";
import { kindOf, postTitle, postWords, rupees, timeAgo } from "@/lib/wall";

export function WallPhoto({ photo, eager = false }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="wl-missing">This photo can&apos;t be shown right now.</span>
    : <img src={photo.imageUrl || photo.thumbnailUrl} alt={photo.caption || ""} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} onError={() => setFailed(true)} />;
}
WallPhoto.propTypes = { photo: PropTypes.object.isRequired, eager: PropTypes.bool };

/** Loves, or takes it back, at once on screen; the server's count replaces the guess. */
export function useLove(post) {
  const { user } = useAuth(), navigate = useNavigate(), client = useQueryClient();
  const [mine, setMine] = useState(null), busy = useRef(false);
  const state = mine || { liked: Boolean(post.liked), likes: Number(post.likes) || 0 };
  const toggle = async (only) => {
    if (!user?.token) { navigate({ to: "/login", state: { from: "/wall-of-happiness" } }); return; }
    if (busy.current || (only === true && state.liked)) return;
    busy.current = true;
    setMine({ liked: !state.liked, likes: Math.max(0, state.likes + (state.liked ? -1 : 1)) });
    try { setMine(await lovePost(post.id, !state.liked)); client.invalidateQueries({ queryKey: ["hall-of-happiness", "wall"], refetchType: "none" }); }
    catch { setMine(state); toast.error("That didn't work. Please try again."); }
    finally { busy.current = false; }
  };
  return { ...state, toggle };
}

/** One party on the wall: its photos, how many loved it, what was served, and a way to book the same. */
export default function WallPost({ post, first = false }) {
  const { user } = useAuth(), love = useLove(post), strip = useRef(null), tapped = useRef(0);
  const [at, setAt] = useState(0), [menuOpen, setMenuOpen] = useState(false), [burst, setBurst] = useState(0);
  const title = postTitle(post), words = postWords(post), kind = kindOf(post.eventType || "Other"), count = post.photos.length;
  const go = to => strip.current?.scrollTo({ left: to * strip.current.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  // Two quick taps on a photo love it, as people expect.
  const tap = event => { const now = event.timeStamp; if (now - tapped.current < 320) { setBurst(n => n + 1); love.toggle(true); tapped.current = 0; } else tapped.current = now; };
  const share = async () => {
    const url = `https://broandbro.in/wall-of-happiness?post=${post.id}`;
    try {
      if (navigator.share) await navigator.share({ title, text: `${title}, on the Wall of Happiness by Bro & Bro`, url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied."); }
    } catch (error) { if (error?.name !== "AbortError") toast.error("The link couldn't be shared."); }
  };
  return <article className="wl-post" data-testid="wall-post">
    <header><img src={kind.art} alt="" /><div><h2>{title}</h2><p>{[post.place, timeAgo(post.publishedAt)].filter(Boolean).join(", ")}</p></div>
      {post.sourceType === "CUSTOMER" && <button type="button" aria-label={`More about ${title}: report or block`} onClick={() => setMenuOpen(true)}><DotsThreeIcon size={26} weight="bold" /></button>}</header>
    <div className="wl-photos" onClick={tap}>
      <div className="wl-strip" ref={strip} tabIndex={count > 1 ? 0 : undefined} role="group" aria-label={`Photos of ${title}`} onScroll={event => setAt(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>
        {post.photos.map((photo, i) => <div key={photo.id}><WallPhoto photo={photo} eager={first && i === 0} /></div>)}</div>
      {burst > 0 && <HeartIcon key={burst} className="wl-burst" weight="fill" aria-hidden="true" />}
      {count > 1 && <><span className="wl-count">{at + 1} of {count}</span>
        {at > 0 && <button type="button" className="wl-prev" aria-label="Previous photo" onClick={event => { event.stopPropagation(); go(at - 1); }}><CaretLeftIcon size={18} weight="bold" /></button>}
        {at < count - 1 && <button type="button" className="wl-next" aria-label="Next photo" onClick={event => { event.stopPropagation(); go(at + 1); }}><CaretRightIcon size={18} weight="bold" /></button>}</>}
    </div>
    <div className="wl-actions"><button type="button" aria-pressed={love.liked} aria-label={`Love ${title}`} onClick={() => love.toggle()}><HeartIcon size={26} weight={love.liked ? "fill" : "regular"} /><b aria-live="polite">{love.likes > 0 ? love.likes.toLocaleString("en-IN") : "Love"}</b></button>
      <button type="button" onClick={share} aria-label={`Share ${title}`}><PaperPlaneTiltIcon size={24} /></button></div>
    {words && <p className="wl-words">{words}</p>}
    <div className="wl-book"><div><strong>{post.perGuest ? `${rupees(post.perGuest)} a guest, ${post.guests} guests` : "Want a party like this?"}</strong><span>{post.menu?.length ? post.menu.join(", ") : "Food by Bro & Bro, for 10 guests or more"}</span></div>
      <Link to="/new-party-order" search={{ from: post.id }} onClick={() => { if (user?.token) seenPosts([post.id], true); }}>Book this party</Link></div>
    <Dialog open={menuOpen} onOpenChange={setMenuOpen}><DialogContent className="wl-dialog"><DialogTitle>{title}</DialogTitle><DialogDescription>Tell us if something is wrong with this post.</DialogDescription>
      <PhotoSafetyActions photo={{ id: post.photos[at]?.id ?? post.photos[0].id, sourceType: post.sourceType }} onDone={() => setMenuOpen(false)} /></DialogContent></Dialog>
  </article>;
}
WallPost.propTypes = { post: PropTypes.object.isRequired, first: PropTypes.bool };
