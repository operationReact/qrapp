import PropTypes from "prop-types";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { CaretRightIcon, HeartIcon } from "@phosphor-icons/react";
import { hallOfHappinessConfigOptions } from "@/query/options/hall-of-happiness";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { wallFeedOptions, wallPosts } from "@/services/wall-service";
import { kindOf, postTitle } from "@/lib/wall";
import "@/styles/wall.css";

function Tile({ post }) {
  const [failed, setFailed] = useState(false), title = postTitle(post), cover = post.photos[0];
  return <Link to="/wall-of-happiness" search={{ post: post.id }} className="wl-tile" aria-label={`${title}${post.likes > 0 ? `, loved by ${post.likes}` : ""}`}>
    <img src={failed ? kindOf(post.eventType || "Other").art : cover.thumbnailUrl || cover.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
    <span><b>{title}</b>{post.likes > 0 && <small><HeartIcon size={13} weight="fill" aria-hidden="true" />{post.likes}</small>}</span></Link>;
}
Tile.propTypes = { post: PropTypes.object.isRequired };

/** Neighbours' parties on the home page, ending in the invitation to have one. */
export default function WallHomeSection() {
  const { activeLocationId } = useActiveLocation();
  const config = useQuery(hallOfHappinessConfigOptions(activeLocationId)), feed = useInfiniteQuery(wallFeedOptions(activeLocationId)), posts = wallPosts(feed).slice(0, 8);
  if (config.isLoading || config.data?.enabled === false || feed.isLoading) return null;
  return <section className="bb-happiness-section wl-home home-desktop-align" data-testid="wall-section" aria-labelledby="wall-heading">
    <div className="wl-home-head"><div><h2 id="wall-heading">Wall of Happiness</h2><p>{posts.length ? "See how your neighbours celebrate" : "Real parties, cooked by Bro & Bro"}</p></div>
      {posts.length > 0 && <Link to="/wall-of-happiness" className="bb-store-view-all">See all <CaretRightIcon size={14} weight="bold" /></Link>}</div>
    <div className="wl-rail" role="region" aria-label="Parties on the wall" tabIndex={0}>
      {posts.map(post => <Tile key={post.id} post={post} />)}
      <Link to="/new-party-order" className="wl-tile wl-invite"><b>Your party next?</b><small>Food for 10 guests or more</small><i>Book a party</i></Link></div>
  </section>;
}
