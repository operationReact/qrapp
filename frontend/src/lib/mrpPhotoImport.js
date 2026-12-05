// Client-only import; never asks the backend to fetch arbitrary URLs.
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const LIMIT = 10 * 1024 * 1024;
export function parseMrpPhotoUrl(value) {
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") throw new Error("Enter a public HTTPS image URL without credentials.");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || /^(?:\d|\[)/.test(host) || /\.(?:local|localhost|internal|test|invalid)$/.test(host)) throw new Error("Enter a public image host.");
  return url;
}
export async function importMrpPhoto(value, signal) {
  const url = parseMrpPhotoUrl(value);
  const response = await fetch(url, { signal, mode: "cors", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Image host rejected the request. Download and upload the image instead.");
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!TYPES[type]) throw new Error("Use a direct JPEG, PNG or WEBP image URL.");
  if (Number(response.headers.get("content-length") || 0) > LIMIT || !response.body) throw new Error("Image must be under 10 MB.");
  const reader = response.body.getReader();
  const chunks = []; let bytes = 0;
  try {
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      bytes += chunk.byteLength;
      if (bytes > LIMIT) { await reader.cancel(); throw new Error("Image must be under 10 MB."); }
      chunks.push(chunk);
    }
  } finally { reader.releaseLock(); }
  if (!bytes) throw new Error("Image is empty.");
  return new File(chunks, "product-photo." + TYPES[type], { type });
}
