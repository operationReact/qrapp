import { useEffect, useState } from "react";
import { FilmSlateIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import RetailMotionArt from "@/components/motion/RetailMotionArt";
import { normalizeMotionArtwork } from "@/lib/retailMotionArtwork";
import { baseURL } from "@/services";
import { generateCategoryMotionArtwork, publishCategoryMotionArtwork, removeCategoryMotionArtwork } from "@/services/category-service";

const resolveUrl = (url) => (url && !url.startsWith("http") ? `${baseURL}${url}` : url);

function errorMessage(error, fallback) {
  const status = error?.response?.status;
  const body = error?.response?.data;
  if (status === 401) return "Please sign in again.";
  if (status === 403) return "You do not have permission for this location.";
  // Server messages are written for admins; never show raw exception class names.
  const text = typeof body === "string" ? body : body?.message;
  if (typeof text === "string" && text.length < 300 && !/^[A-Z]\w+Exception\b/.test(text)) return text;
  if (status === 429) return "The image service is busy. Please try again in a minute.";
  if (error?.code === "ECONNABORTED") return "Generation is taking longer than usual. Try again in a minute.";
  return fallback;
}

function LayerChip({ label, layer }) {
  return (
    <figure className="mrp-motion-layer">
      <div className="mrp-motion-checker"><img src={layer.url} alt="" loading="lazy" /></div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/**
 * Admin studio for AI motion artwork. One click: the AI draws a sprite sheet from the category
 * name and its real products, the server cuts it into layers, and the result plays here exactly
 * as customers will see it, with its layer breakdown, before anything is published.
 */
export default function MotionArtworkStudio({ category, locationId, disabled, onChanged }) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState("");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [replay, setReplay] = useState(0);
  const published = category?.motionArtwork || null;

  useEffect(() => {
    if (busy !== "generate") return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  const elapsed = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
  const waitLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;

  if (!category?.id) return null;

  const showing = draft || published;
  const scene = normalizeMotionArtwork(showing, resolveUrl);

  const requestWithOneBusyRetry = async () => {
    try {
      return await generateCategoryMotionArtwork(category.id, locationId, direction.trim());
    } catch (err) {
      // Another picture (e.g. a still image) just used the shared image slot: wait it out once.
      const retryAfter = Number(err?.response?.headers?.["retry-after"]);
      if (err?.response?.status !== 429 || !(retryAfter > 0) || retryAfter > 30) throw err;
      const until = Date.now() + retryAfter * 1000;
      setWaitUntil(until);
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000 + 500));
      setWaitUntil(0);
      return generateCategoryMotionArtwork(category.id, locationId, direction.trim());
    }
  };

  const generate = async () => {
    const started = Date.now();
    setStartedAt(started);
    setNow(started);
    setBusy("generate");
    setError("");
    try {
      const result = await requestWithOneBusyRetry();
      if (!result?.draft) throw new Error("No artwork returned");
      setDraft(result.draft);
      setReplay((value) => value + 1);
    } catch (err) {
      setError(errorMessage(err, "Could not generate motion artwork. Please try again."));
    } finally {
      setWaitUntil(0);
      setBusy("");
    }
  };

  const publish = async () => {
    setBusy("publish");
    setError("");
    try {
      await publishCategoryMotionArtwork(category.id, locationId);
      setDraft(null);
      await onChanged?.();
      toast.success(`${category.name} motion artwork is live`);
    } catch (err) {
      setError(errorMessage(err, "Could not publish. Please try again."));
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    setBusy("remove");
    setError("");
    try {
      await removeCategoryMotionArtwork(category.id, locationId);
      setDraft(null);
      await onChanged?.();
      toast.success("Motion artwork removed; the still image is shown instead");
    } catch (err) {
      setError(errorMessage(err, "Could not remove motion artwork."));
    } finally {
      setBusy("");
    }
  };

  const locked = disabled || Boolean(busy);

  return (
    <div className="grid gap-2">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => { setOpen(!open); setError(""); }}
        className="mrp-motion-toggle"
      >
        <FilmSlateIcon size={18} aria-hidden="true" />
        {open ? "Close motion studio" : published ? "Motion artwork · live" : "Create motion artwork"}
      </button>

      {open && (
        <div className="mrp-motion-studio" data-testid={`motion-studio-${category.id}`}>
          <div className="mrp-motion-preview">
            {busy === "generate" ? (
              <div className="mrp-motion-working" role="status" aria-live="polite">
                <span className="mrp-motion-spinner" aria-hidden="true" />
                <strong>Building {category.name}</strong>
                <ol>
                  <li>Drawing a hero pack, two companions and loose pieces from this category's products</li>
                  <li>Cutting every item out of the sheet onto its own transparent layer</li>
                  <li>Sampling the stage colours from the packaging</li>
                </ol>
                <span className="mrp-motion-elapsed">
                  {waitLeft > 0 ? `Image service busy with another picture, starting in ${waitLeft}s…` : `${elapsed}s · usually 30–60s`}
                </span>
              </div>
            ) : scene ? (
              <>
                <div className="mrp-motion-stage-frame">
                  <RetailMotionArt artwork={showing} resolveUrl={resolveUrl} seed={category.name.trim().toLowerCase()} variant="stage" replayKey={replay} />
                </div>
                <div className="mrp-motion-meta">
                  <span className={`mrp-motion-badge${draft ? "" : " mrp-motion-badge--live"}`}>{draft ? "Preview, not published" : "Live for customers"}</span>
                  <div className="mrp-motion-tile-preview" title="Actual size on the home page">
                    <div className="mrp-motion-tile-art">
                      <RetailMotionArt artwork={showing} resolveUrl={resolveUrl} seed={category.name.trim().toLowerCase()} variant="tile" replayKey={replay} />
                    </div>
                    <span>{category.name}</span>
                  </div>
                  <button type="button" onClick={() => setReplay((value) => value + 1)} className="mrp-motion-replay">
                    <ArrowClockwiseIcon size={14} aria-hidden="true" /> Replay
                  </button>
                </div>
              </>
            ) : (
              <p className="mrp-motion-empty">
                The AI designs a hero pack, two companions and loose pieces for <strong>{category.name}</strong> from the products in it,
                then animates them as a 3D stage. Nothing goes live until you publish.
              </p>
            )}
          </div>

          {scene && busy !== "generate" && (
            <div className="mrp-motion-layers" aria-label="Animation layers">
              <LayerChip label="Hero" layer={scene.hero} />
              {scene.companions.map((layer, index) => <LayerChip key={layer.url} label={`Companion ${index + 1}`} layer={layer} />)}
              {scene.pieces.slice(0, 4).map((layer, index) => <LayerChip key={layer.url} label={`Piece ${index + 1}`} layer={layer} />)}
              {scene.pieces.length > 4 && <span className="mrp-motion-more">+{scene.pieces.length - 4} pieces</span>}
              <div className="mrp-motion-palette" aria-label="Stage colours sampled from the packaging">
                {Object.entries(scene.palette).map(([key, value]) => <span key={key} title={`${key} ${value}`} style={{ background: value }} />)}
              </div>
            </div>
          )}

          <label className="grid gap-1 text-xs font-semibold text-stone-700">
            Creative direction (optional)
            <textarea
              value={direction}
              maxLength={300}
              disabled={locked}
              onChange={(event) => setDirection(event.target.value)}
              placeholder="e.g. summer feel, mango flavours, glossy foil packs"
              className="min-h-14 rounded-lg border border-stone-200 bg-white p-2 text-sm font-normal"
            />
          </label>

          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={locked} onClick={generate} className="mrp-artwork-primary">
              {busy === "generate" ? "Generating…" : draft || published ? "Generate new version" : "Generate motion preview"}
            </button>
            {draft && <button type="button" disabled={locked} onClick={publish} className="mrp-artwork-primary">{busy === "publish" ? "Publishing…" : "Publish motion"}</button>}
            {draft && published && <button type="button" disabled={locked} onClick={() => { setDraft(null); setReplay((v) => v + 1); }} className="px-2 text-xs font-semibold text-stone-600">Show live version</button>}
            {published && !draft && <button type="button" disabled={locked} onClick={remove} className="px-2 text-xs font-semibold text-[#d92334]">{busy === "remove" ? "Removing…" : "Remove motion"}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
