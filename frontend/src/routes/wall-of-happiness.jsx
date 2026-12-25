import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import BackLink from "@/components/shared/BackLink";
import Navbar from "@/components/shared/Navbar";
import CustomerHallPhotoUpload from "@/components/CustomerHallPhotoUpload";
import WallPost from "@/components/wall/WallPost";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { hasPhotoSharing } from "@/lib/loginOptions";
import { myPartyOrdersOptions } from "@/query/options/party-orders";
import { getHallBlocks, getHallOfHappinessEligibility, unblockAllHallOwners } from "@/services/hall-of-happiness-service";
import { seenPosts, wallFeedOptions, wallPostOptions, wallPosts } from "@/services/wall-service";
import { kindOf } from "@/lib/wall";
import { meaningfulMemoryText } from "@/lib/customerHomePresentation";
import "@/styles/wall.css";

export const Route = createFileRoute("/wall-of-happiness")({
  // The iPhone app has no photo sharing.
  beforeLoad: () => { if (!hasPhotoSharing()) throw redirect({ to: "/", replace: true }); },
  validateSearch: search => (Number.isInteger(Number(search.post)) && Number(search.post) > 0 ? { post: Number(search.post) } : {}),
  component: WallPage,
});

/** The newest finished party whose photos can still be shared. */
function usePartyToShare(signedIn) {
  const orders = useQuery({ ...myPartyOrdersOptions, enabled: signedIn });
  const done = useMemo(() => (Array.isArray(orders.data) ? orders.data : []).filter(order => order.status === "COMPLETED").slice(0, 5), [orders.data]);
  const checks = useQueries({ queries: done.map(order => ({ queryKey: ["hall-of-happiness", "eligibility", order.id], queryFn: () => getHallOfHappinessEligibility(order.id), staleTime: 60_000 })) });
  return done[checks.findIndex(check => check.data?.eligible)] || null;
}

function WallPage() {
  const { user } = useAuth(), signedIn = Boolean(user?.token), { activeLocationId } = useActiveLocation(), { post: linkedId } = Route.useSearch();
  const [kind, setKind] = useState(""), [sharing, setSharing] = useState(false), client = useQueryClient();
  const everything = useInfiniteQuery(wallFeedOptions(activeLocationId)), feed = useInfiniteQuery(wallFeedOptions(activeLocationId, kind)), linked = useQuery(wallPostOptions(linkedId));
  const types = (everything.data?.pages?.[0]?.types || []).filter(meaningfulMemoryText), shown = wallPosts(feed), party = usePartyToShare(signedIn);
  // A shared link opens on its own post, then carries on with the rest.
  const posts = linkedId && !kind ? [...(linked.data ? [linked.data] : []), ...shown.filter(post => post.id !== linkedId)] : shown;
  const ids = posts.map(post => post.id).join(","), counted = useRef(new Set());
  useEffect(() => {
    const fresh = ids.split(",").filter(Boolean).map(Number).filter(id => !counted.current.has(id));
    if (!signedIn || !fresh.length) return;
    fresh.forEach(id => counted.current.add(id)); seenPosts(fresh);
  }, [ids, signedIn]);
  const blocks = useQuery({ queryKey: ["hall-of-happiness", "blocks"], queryFn: getHallBlocks, enabled: signedIn }), blocked = blocks.data?.count || 0;
  const unblock = useMutation({ mutationFn: unblockAllHallOwners, onSuccess: () => client.invalidateQueries({ queryKey: ["hall-of-happiness"] }) });

  return <div className="page-shell"><Navbar /><main className="wl-page" data-testid="wall-page">
    <header className="wl-top"><BackLink to="/" className="wl-back"><ArrowLeftIcon size={20} /> Back</BackLink>
      <div className="wl-title"><div><h1>Wall of Happiness</h1><p>by Bro &amp; Bro</p></div>
        {party ? <button type="button" className="wl-gold" onClick={() => setSharing(true)}>Get on the wall</button> : <Link to="/new-party-order" className="wl-gold">Book a party</Link>}</div>
      {types.length > 1 && <div className="wl-kinds" role="group" aria-label="Kind of party">{["", ...types].map(type => <button key={type} type="button" aria-pressed={kind === type} onClick={() => setKind(type)}><img src={type ? kindOf(type).art : "/wall/feast.svg"} alt="" /><span>{type ? kindOf(type).label : "All"}</span></button>)}</div>}</header>
    <p className="wl-how">{party ? "Your party is done. Share its photos and see it here." : <><b>Get on the wall:</b> book a party of ₹1,499 or more, then share your photos.</>}</p>
    {linkedId && linked.isError && !kind && <p className="wl-note" role="status">That party is no longer on the wall. Here are others.</p>}
    {feed.isLoading ? <div className="wl-skeleton" role="status" aria-label="Loading parties" /> : feed.isError && !posts.length ? <p className="wl-note" role="alert">The wall didn&apos;t load. <button type="button" onClick={() => feed.refetch()}>Try again</button></p>
      : posts.length ? posts.map((post, i) => <WallPost key={post.id} post={post} first={i === 0} />)
        : <section className="wl-empty"><img src="/wall/birthday.svg" alt="" /><h2>Be the first on the wall</h2><p>Book a party with us and share your photos when it&apos;s done.</p><Link to="/new-party-order" className="wl-main">Book a party</Link></section>}
    {feed.hasNextPage && <button type="button" className="wl-more" disabled={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()}>{feed.isFetchingNextPage ? "Loading…" : "Show more parties"}</button>}
    {blocked > 0 && <p className="wl-note">You&apos;ve blocked {blocked} {blocked === 1 ? "person" : "people"}. <button type="button" disabled={unblock.isPending} onClick={() => unblock.mutate()}>{blocked === 1 ? "Unblock" : "Unblock all"}</button></p>}
    {party && <CustomerHallPhotoUpload order={party} hidden open={sharing} onOpenChange={setSharing} />}
  </main></div>;
}
