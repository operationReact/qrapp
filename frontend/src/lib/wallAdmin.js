// The team's side of the Wall of Happiness: photos put together into parties, and what each button has to send.
import { PARTY_KINDS } from "./wall.js";

const WAITING = ["PENDING_REVIEW", "PENDING", "CUSTOMER_UPLOAD"], SAVED = ["APPROVED", "UNPUBLISHED"];
export const isWaiting = (photo) => WAITING.includes(photo.status);
export const isKind = (value) => PARTY_KINDS.some((kind) => kind.value === value);

/** Photos shared together, or added together by the team, are one party. */
export function wallParties(photos) {
  const groups = new Map();
  for (const photo of Array.isArray(photos) ? photos : []) {
    const curated = photo.sourceType === "ADMIN_CURATED", key = photo.submissionId ? `s${photo.submissionId}` : `p${photo.joinsPhotoId || photo.id}`;
    if (!groups.has(key)) groups.set(key, { key, curated, photos: [] });
    groups.get(key).photos.push(photo);
  }
  return [...groups.values()].map((group) => {
    const list = group.photos.sort((a, b) => a.id - b.id), first = list[0], kind = first.eventType || first.eventLabel || "", up = list.filter((photo) => photo.status === "PUBLISHED");
    // Older posts by the team kept the party's name where the kind now is.
    const old = group.curated && kind && !isKind(kind);
    return {
      ...group, photos: list, kind,
      postId: group.curated ? first.joinsPhotoId || first.id : first.id,
      title: (group.curated ? (old ? kind : first.caption) : first.title) || "", words: (group.curated ? (old ? first.caption : first.description) : first.caption) || "",
      by: group.curated ? "Added by the team" : first.customerName || "A customer", place: first.global ? "Every location" : first.locationName || "", locationId: first.locationId ?? null,
      everywhere: Boolean(first.global), front: Math.min(...list.map((photo) => photo.displayOrder ?? 0)) < 0, agreed: list.every((photo) => photo.consentStatus === "GRANTED"),
      state: list.some(isWaiting) ? "waiting" : up.length ? "up" : list.some((photo) => SAVED.includes(photo.status)) ? "down" : "declined", latest: Math.max(...list.map((photo) => Date.parse(photo.publishedAt || photo.createdAt) || 0)),
    };
  }).sort((a, b) => b.front - a.front || b.latest - a.latest);
}

/** The server's steps that take a photo up on the wall from where it is now. */
export const stepsUp = (status) => (status === "PUBLISHED" ? [] : status === "APPROVED" ? ["publish"] : ["approve", "publish"]);

/** What changed in the edit form, photo by photo. Empty when nothing did. */
export function wallChanges(party, form) {
  const text = {}, all = {}, changes = [];
  const title = form.title.trim(), words = form.words.trim();
  if (party.curated) {
    if (title !== party.title || words !== party.words || form.kind !== party.kind) Object.assign(all, { caption: title, description: words, eventLabel: form.kind });
    if (form.everywhere !== party.everywhere) { all.global = form.everywhere; if (!form.everywhere) all.locationId = form.locationId; }
  } else { if (title !== party.title) text.title = title; if (words !== party.words) text.caption = words; }
  if (form.front !== party.front) all.displayOrder = form.front ? -1 : 0;
  party.photos.forEach((photo, i) => { const change = { ...all, ...(i === 0 ? text : {}) }; if (Object.keys(change).length) changes.push({ id: photo.id, change }); });
  return changes;
}
