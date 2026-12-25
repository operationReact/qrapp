import PropTypes from "prop-types";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HeartIcon, ListIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useSidebar } from "@/components/ui/sidebar";
import WallStudio from "@/components/admin/wall/WallStudio";
import WallEditor from "@/components/admin/wall/WallEditor";
import { useAuth } from "@/context/AuthContext";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { canSelectAllLocations } from "@/lib/roles";
import { hallOfHappinessConfigOptions } from "@/query/options/hall-of-happiness";
import { getAdminWallPhotos, getWallStats, runHallPhotoAction, setHallOfHappinessEnabled } from "@/services/hall-of-happiness-service";
import { isWaiting, wallParties } from "@/lib/wallAdmin";
import "@/styles/celebrations.css";
import "@/styles/wall-admin.css";

export const Route = createFileRoute("/admin/(orders)/hall-of-happiness")({
  validateSearch: (search) => ({ ...(search.add ? { add: true } : {}), ...(typeof search.party === "string" && /^[ps]\d+$/.test(search.party) ? { party: search.party } : {}) }),
  component: WallAdminPage,
});
const STATES = ["PENDING_REVIEW", "CUSTOMER_UPLOAD", "PUBLISHED", "APPROVED", "UNPUBLISHED", "REJECTED"];

function WallAdminPage() {
  const { add, party: open } = Route.useSearch(), navigate = useNavigate(), { user } = useAuth(), { activeLocation, activeLocationId, isAllLocations } = useActiveLocation();
  const canGlobal = canSelectAllLocations(user), location = isAllLocations || activeLocationId == null ? null : { id: activeLocationId, name: activeLocation?.name || activeLocation?.title || "this location" };
  const query = useQuery({ queryKey: ["admin", "hall-of-happiness", "wall", location?.id ?? "all"], queryFn: () => getAdminWallPhotos(STATES, location?.id), staleTime: 30_000 });
  const parties = wallParties(query.data), show = (search) => navigate({ to: "/admin/hall-of-happiness", search }), home = () => navigate({ to: "/admin/hall-of-happiness", search: {}, replace: true });
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [add, open]);
  const editing = open && parties.find((party) => party.key === open);
  if (add) return <WallStudio location={location} canGlobal={canGlobal} onClose={home} />;
  if (editing) return <WallEditor key={editing.key} party={editing} location={location} canGlobal={canGlobal} onClose={home} />;
  return <Wall parties={parties} query={query} location={location} canGlobal={canGlobal} onOpen={(key) => show({ party: key })} onAdd={() => show({ add: true })} />;
}

function Wall({ parties, query, location, canGlobal, onOpen, onAdd }) {
  const { toggleSidebar } = useSidebar(), client = useQueryClient(), config = useQuery(hallOfHappinessConfigOptions(location?.id)), [list, setList] = useState(null);
  const refresh = () => { client.invalidateQueries({ queryKey: ["admin", "hall-of-happiness"] }); client.invalidateQueries({ queryKey: ["hall-of-happiness"] }); };
  const flip = useMutation({ mutationFn: (enabled) => setHallOfHappinessEnabled(location.id, enabled), onSuccess: (_, enabled) => { refresh(); toast.success(enabled ? "Customers can see the wall." : "The wall is hidden from customers."); }, onError: () => toast.error("Could not change the wall. Please try again.") });
  const waiting = parties.filter((party) => party.state === "waiting"), up = parties.filter((party) => party.state === "up"), down = parties.filter((party) => party.state === "down"), declined = parties.filter((party) => party.state === "declined");
  const ids = up.map((party) => party.postId), stats = useQuery({ queryKey: ["admin", "hall-of-happiness", "stats", ids], queryFn: () => getWallStats(ids.slice(0, 100)), enabled: ids.length > 0, staleTime: 60_000 }), count = new Map((Array.isArray(stats.data) ? stats.data : []).map((one) => [one.id, one]));
  const enabled = config.data?.enabled === true, others = list === "down" ? down : list === "declined" ? declined : [];
  return <main className="wa" data-testid="wall-admin">
    <header className="wa-top"><div><button type="button" className="wa-menu" aria-label="Open admin menu" onClick={toggleSidebar}><ListIcon size={22} weight="bold" /></button><h1 className="cl-display">Wall of <span>Happiness</span></h1>
      {canGlobal && location && <label className="wa-power"><b>{config.isLoading ? "…" : enabled ? "Wall is on" : "Wall is off"}</b><input type="checkbox" role="switch" aria-label="Show the wall to customers" checked={flip.isPending ? flip.variables : enabled} disabled={flip.isPending || !config.data} onChange={(event) => flip.mutate(event.target.checked)} /><i aria-hidden="true" /></label>}</div><p>{location ? location.name : "All locations"}</p></header>
    {query.isError ? <div className="wa-queue"><div className="wa-clear" role="alert"><strong className="cl-display">The wall didn’t load</strong><button type="button" onClick={() => query.refetch()}>Try again</button></div></div>
      : query.isLoading ? <div className="wa-queue"><div className="wa-wait" role="status" aria-label="Loading the wall" /></div>
        : <><section className="wa-queue" aria-label="Waiting for you">{waiting.length ? <Review key={waiting[0].key} party={waiting[0]} left={waiting.length} onDone={refresh} /> : <div className="wa-clear"><strong className="cl-display">All caught up</strong><span>New party photos land here for you to check.</span></div>}</section>
          <section className="wa-up" aria-label="On the wall"><div className="wa-head"><h2 className="cl-display">On the wall</h2><button type="button" onClick={onAdd}><PlusIcon size={18} weight="bold" aria-hidden="true" />Add a party</button></div>
            {up.length ? <Prints parties={up} onOpen={onOpen} foot={(party) => <><HeartIcon size={15} weight="fill" aria-label="Loves" />{count.get(party.postId)?.loved ?? 0}<span>{count.get(party.postId)?.booked ? `${count.get(party.postId).booked} booked` : party.front ? "At the front" : ""}</span></>} /> : <p className="wa-none">Nothing is up yet. Add a party you cooked for.</p>}
            {down.length + declined.length > 0 && <div className="wa-others" role="group" aria-label="Not on the wall">{[["down", "Not on the wall", down], ["declined", "Declined", declined]].map(([key, label, all]) => all.length > 0 && <button key={key} type="button" aria-pressed={list === key} onClick={() => setList(list === key ? null : key)}>{label}, {all.length}</button>)}</div>}
            {others.length > 0 && <Prints parties={others} onOpen={onOpen} faded foot={(party) => <span>{party.by}</span>} />}</section></>}
  </main>;
}
Wall.propTypes = { parties: PropTypes.array.isRequired, query: PropTypes.object.isRequired, location: PropTypes.object, canGlobal: PropTypes.bool, onOpen: PropTypes.func.isRequired, onAdd: PropTypes.func.isRequired };

/** The next party to check. A photo can be left out before the rest goes up. */
function Review({ party, left, onDone }) {
  const photos = party.photos.filter(isWaiting), [at, setAt] = useState(0), [out, setOut] = useState([]), shown = photos[at] || photos[0], isOut = out.includes(shown.id);
  const act = useMutation({
    mutationFn: async (yes) => { for (const photo of photos) for (const step of yes && !out.includes(photo.id) ? ["approve", "publish"] : ["reject"]) await runHallPhotoAction(photo.id, step); return yes; },
    onSuccess: (yes) => toast.success(yes ? "It’s on the wall." : "Declined. You can find it under Declined."), onError: () => toast.error("That didn’t go through. Please try again."), onSettled: onDone,
  });
  return <article className="wa-review" data-gone={act.isPending || undefined}>
    <div className="wa-look"><img src={shown.imageUrl || shown.thumbnailUrl} alt={`Photo ${at + 1} of ${photos.length}`} data-out={isOut || undefined} /><b>{left} to look at</b>
      {photos.length > 1 && <><button type="button" className="wa-out" aria-pressed={isOut} onClick={() => setOut(isOut ? out.filter((id) => id !== shown.id) : [...out, shown.id])}>{isOut ? "Left out. Put back" : "Leave this one out"}</button><div role="group" aria-label="Photos">{photos.map((photo, i) => <button key={photo.id} type="button" aria-pressed={i === at} aria-label={`Photo ${i + 1}`} data-out={out.includes(photo.id) || undefined} onClick={() => setAt(i)}><img src={photo.thumbnailUrl} alt="" /></button>)}</div></>}</div>
    <div className="wa-say"><div><strong>{party.title || party.kind || "A party"}</strong>{party.words && party.words !== party.title && <p>“{party.words}”</p>}<span>{party.by}{party.place && `, ${party.place}`}</span>{!party.agreed && <span data-bad>They took back their permission</span>}</div>
      <button type="button" className="wa-no" aria-label="Decline" disabled={act.isPending} onClick={() => act.mutate(false)}><XIcon size={24} weight="bold" /></button><button type="button" className="wa-yes" aria-label="Put it on the wall" disabled={act.isPending || !party.agreed || out.length === photos.length} onClick={() => act.mutate(true)}><HeartIcon size={31} weight="fill" /></button></div>
  </article>;
}
Review.propTypes = { party: PropTypes.object.isRequired, left: PropTypes.number.isRequired, onDone: PropTypes.func.isRequired };

function Prints({ parties, onOpen, foot, faded }) {
  return <div className="wa-prints" data-faded={faded || undefined}>{parties.map((party) => { const cover = party.photos.find((photo) => photo.status === "PUBLISHED") || party.photos[0]; return <div key={party.key}><button type="button" className="wa-print" aria-label={`Edit ${party.title || "party"}`} onClick={() => onOpen(party.key)}><span className="wa-photo"><img src={cover.thumbnailUrl || cover.imageUrl} alt="" loading="lazy" />{party.photos.length > 1 && <small>{party.photos.length}</small>}</span><strong>{party.title || party.kind || "Party"}</strong><p>{foot(party)}</p></button></div>; })}</div>;
}
Prints.propTypes = { parties: PropTypes.array.isRequired, onOpen: PropTypes.func.isRequired, foot: PropTypes.func.isRequired, faded: PropTypes.bool };
