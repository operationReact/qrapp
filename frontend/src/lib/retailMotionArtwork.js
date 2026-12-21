// Turns an AI-generated motion artwork manifest (see backend RetailMotionArtworkService)
// into a ready-to-render scene description. Pure functions so they are node-testable.
//
// Manifest shape (version 1):
//   { version, palette: { light, base, deep, accent, glow },
//     hero: { url, width, height }, companions: [{...}, {...}], pieces: [{...}] }

const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK_PALETTE = { light: "#fde3e1", base: "#f4a39c", deep: "#8f2a22", accent: "#e8483c", glow: "#f2836f" };
const MAX_PIECES = 7;

function safeLayer(layer, resolveUrl) {
  if (!layer || typeof layer.url !== "string" || !layer.url) return null;
  const width = Number(layer.width);
  const height = Number(layer.height);
  if (!(width > 0) || !(height > 0)) return null;
  return { url: resolveUrl(layer.url), width, height, aspect: width / height };
}

/** Validates a manifest. Returns null when it cannot be animated, so callers fall back to the still image. */
export function normalizeMotionArtwork(manifest, resolveUrl = (url) => url) {
  if (!manifest || typeof manifest !== "object") return null;
  const hero = safeLayer(manifest.hero, resolveUrl);
  if (!hero) return null;
  const companions = (Array.isArray(manifest.companions) ? manifest.companions : [])
    .map((layer) => safeLayer(layer, resolveUrl)).filter(Boolean).slice(0, 2);
  const pieces = (Array.isArray(manifest.pieces) ? manifest.pieces : [])
    .map((layer) => safeLayer(layer, resolveUrl)).filter(Boolean).slice(0, MAX_PIECES);
  const raw = manifest.palette || {};
  const palette = Object.fromEntries(Object.entries(FALLBACK_PALETTE)
    .map(([key, fallback]) => [key, HEX.test(raw[key] || "") ? raw[key] : fallback]));
  return { hero, companions, pieces, palette };
}

// Deterministic "random" so every render (and the server-rendered admin preview) matches.
function seeded(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function hashString(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Burst trajectories for the loose pieces. Each piece leaves from behind the hero, flies to a
 * resting slot on a ring around it (upper arc first, so pieces never hide behind the plinth),
 * spins its own amount and then drifts on its own period. Units are % of the scene (cqw).
 */
export function pieceTrajectories(allPieces, seedKey = "", { limit = MAX_PIECES, scale = 1 } = {}) {
  const pieces = allPieces.slice(0, limit);
  const random = seeded(hashString(seedKey) + pieces.length);
  const count = pieces.length;
  return pieces.map((piece, index) => {
    // Spread across an arc from lower-left, over the top, to lower-right.
    const t = count === 1 ? 0.5 : index / (count - 1);
    const order = index % 2 === 0 ? t / 2 : 1 - t / 2; // alternate sides, biggest pieces closest to centre
    const angle = (-196 + order * 212 + (random() - 0.5) * 16) * (Math.PI / 180);
    const radius = 36 + random() * 9;
    const size = Math.max(8, 15.5 - index * 1.3 + (random() - 0.5) * 2) * scale;
    return {
      ...piece,
      x: Math.round(Math.cos(angle) * radius * 10) / 10,
      y: Math.round((Math.sin(angle) * radius * 0.8 - 10) * 10) / 10,
      overshoot: 1.18 + random() * 0.14,
      size: Math.round(size * 10) / 10,
      spin: Math.round((random() > 0.5 ? 1 : -1) * (200 + random() * 320)),
      rest: Math.round((random() - 0.5) * 50),
      delay: Math.round((0.52 + index * 0.06 + random() * 0.05) * 100) / 100,
      drift: Math.round((3.8 + random() * 2.6) * 10) / 10,
      depth: Math.round((0.6 + random() * 0.8) * 100) / 100,
    };
  });
}

/** Sizes the hero and companions to fill the stage regardless of their aspect ratio. */
export function layerBox(layer, maxWidth, maxHeight) {
  const width = Math.min(maxWidth, maxHeight * layer.aspect);
  return { width: Math.round(width * 10) / 10, height: Math.round((width / layer.aspect) * 10) / 10 };
}
