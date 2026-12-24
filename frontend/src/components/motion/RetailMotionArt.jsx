import { useEffect, useMemo, useRef, useState } from "react";
import { hashString, layerBox, normalizeMotionArtwork, pieceTrajectories } from "@/lib/retailMotionArtwork";
import "@/styles/retail-motion-art.css";

function preload(urls) {
  return Promise.all(urls.map((url) => new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => (image.decode ? image.decode().catch(() => {}).then(() => resolve(true)) : resolve(true));
    image.onerror = () => resolve(false);
    image.src = url;
  })));
}

/**
 * A miniature 3D product stage built entirely from AI-generated layers: a palette-matched
 * backdrop with turning light rays, the hero pack launching out of the tile with squash and
 * stretch, two companions swinging in on separate depth planes, individual pieces bursting
 * out, bobbing and being tossed again every loop, a gloss sweep clipped to the hero's silhouette, and a
 * contact shadow that breathes with the hero. Pointer movement tilts every plane by its depth.
 *
 * Works for any category: nothing here knows what "chips" or "drinks" are.
 *
 * @param artwork   raw manifest from the API (category.motionArtwork)
 * @param playing   false pauses every animation (e.g. tile scrolled off screen)
 * @param fallback  still image URL shown until the layers are decoded, or if they fail
 * @param seed      stable string (category name) so each category gets its own trajectories
 * @param variant   "tile" (home rail, pops out of its frame) or "stage" (admin preview)
 */
export default function RetailMotionArt({ artwork, playing = true, fallback, seed = "", variant = "tile", resolveUrl, replayKey = 0 }) {
  const scene = useMemo(() => normalizeMotionArtwork(artwork, resolveUrl), [artwork, resolveUrl]);
  // The small home tile carries fewer pieces so the hero stays readable.
  const pieces = useMemo(() => (scene
    ? pieceTrajectories(scene.pieces, seed, variant === "tile" ? { limit: 5, scale: 1.05 } : undefined)
    : []), [scene, seed, variant]);
  const rootRef = useRef(null);
  const layerKey = scene ? [scene.hero, ...scene.companions, ...scene.pieces].map((layer) => layer.url).join("|") : "";
  // State is keyed by the layers (and replay count) it belongs to, so a new manifest or a replay
  // starts fresh without resetting state inside an effect.
  const [loaded, setLoaded] = useState({ key: "", ok: false });
  const [enteredKey, setEnteredKey] = useState("");
  const ready = loaded.key === layerKey && loaded.ok;
  const failed = loaded.key === layerKey && !loaded.ok;
  const entryKey = `${layerKey}#${replayKey}`;
  const entered = enteredKey === entryKey;

  useEffect(() => {
    if (!layerKey) return undefined;
    let cancelled = false;
    preload(layerKey.split("|")).then((results) => {
      if (!cancelled) setLoaded({ key: layerKey, ok: Boolean(results[0]) });
    });
    return () => { cancelled = true; };
  }, [layerKey]);

  // Entrance plays the first time the stage is both decoded and on screen, and again on replay.
  useEffect(() => {
    if (!ready || !playing || entered) return undefined;
    const frame = requestAnimationFrame(() => setEnteredKey(entryKey));
    return () => cancelAnimationFrame(frame);
  }, [ready, playing, entered, entryKey]);

  if (!scene || failed) {
    return fallback ? <img className="rma-fallback" src={fallback} alt="" loading="lazy" decoding="async" /> : null;
  }

  const onPointerMove = (event) => {
    const node = rootRef.current;
    if (!node || event.pointerType === "touch") return;
    const rect = node.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    node.style.setProperty("--rma-tx", Math.max(-1, Math.min(1, x)).toFixed(3));
    node.style.setProperty("--rma-ty", Math.max(-1, Math.min(1, y)).toFixed(3));
  };
  const onPointerLeave = () => {
    rootRef.current?.style.setProperty("--rma-tx", "0");
    rootRef.current?.style.setProperty("--rma-ty", "0");
  };

  const { palette, hero, companions } = scene;
  // In the small home tile the hero is drawn taller than the frame so it pops out over the top edge.
  const tile = variant === "tile";
  const heroBox = layerBox(hero, tile ? 70 : 60, tile ? 84 : 62);
  const companionBoxes = companions.map((layer) => layerBox(layer, tile ? 40 : 30, tile ? 52 : 40));

  return (
    <div
      ref={rootRef}
      key={replayKey}
      className={`rma rma--${variant}`}
      data-ready={ready}
      data-entered={entered}
      data-playing={playing}
      aria-hidden="true"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      style={{
        // Each category keeps its own beat, so neighbouring tiles never move in lockstep.
        "--rma-loop": `${(6.4 + (hashString(seed) % 15) / 10).toFixed(1)}s`,
        "--rma-light": palette.light,
        "--rma-base": palette.base,
        "--rma-deep": palette.deep,
        "--rma-accent": palette.accent,
        "--rma-glow": palette.glow,
        "--rma-hero": `url("${hero.url}")`,
      }}
    >
      {fallback && <img className="rma-fallback rma-fallback--under" src={fallback} alt="" loading="lazy" decoding="async" />}
      <div className="rma-stage">
        <div className="rma-rays" />
        <div className="rma-halo" />
        <div className="rma-floor" />
      </div>
      <div className="rma-shadow" />

      {companions.map((layer, index) => (
        <div
          key={layer.url}
          className={`rma-plane rma-companion rma-companion--${index === 0 ? "left" : "right"}`}
          style={{ width: `${companionBoxes[index].width}cqw`, height: `${companionBoxes[index].height}cqw`, "--rma-depth": 0.55 }}
        >
          <div className="rma-move"><img src={layer.url} alt="" draggable={false} /></div>
        </div>
      ))}

      <div className="rma-plane rma-hero" style={{ width: `${heroBox.width}cqw`, height: `${heroBox.height}cqw`, "--rma-depth": 1 }}>
        <div className="rma-move">
          <img src={hero.url} alt="" draggable={false} />
          <div className="rma-gloss" />
        </div>
      </div>

      {pieces.map((piece, index) => (
        <div
          key={`${piece.url}-${index}`}
          className="rma-plane rma-piece"
          style={{
            width: `${piece.size}cqw`,
            aspectRatio: `${piece.aspect}`,
            "--rma-depth": piece.depth,
            "--px": `${piece.x}cqw`,
            "--py": `${piece.y}cqw`,
            "--po": piece.overshoot,
            "--spin": `${piece.spin}deg`,
            "--rest": `${piece.rest}deg`,
            "--delay": `${piece.delay}s`,
            "--drift": `${piece.drift}s`,
          }}
        >
          <div className="rma-move"><img src={piece.url} alt="" draggable={false} /></div>
        </div>
      ))}

      <span className="rma-spark rma-spark--a" />
      <span className="rma-spark rma-spark--b" />
      <span className="rma-spark rma-spark--c" />
    </div>
  );
}
