/** Changes a partner asks for before signing, and our answers. The server cuts the agreement into the same parts. */
export function partsOf(terms) {
  return String(terms || "").replace(/\r\n/g, "\n").trim().split(/\n{2,}/).map((block, index) => {
    const end = block.indexOf("\n");
    return end > 0 && end < 80 ? { index, heading: block.slice(0, end), text: block.slice(end + 1) } : { index, heading: null, text: block };
  });
}
export const countOf = (n, word = "suggestion") => `${n} ${word}${n === 1 ? "" : "s"}`;

const same = (a, b) => a.trim() === b.trim();
/** What changed between two wordings, with only a few unchanged words around it. */
export function changeOf(before, after, around = 9) {
  const a = before.split(/(?<=\s)/), b = after.split(/(?<=\s)/);
  let start = 0, end = 0;
  while (start < a.length && start < b.length && same(a[start], b[start])) start++;
  while (end < a.length - start && end < b.length - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
  const lead = b.slice(Math.max(0, start - around), start).join(""), tail = end ? b.slice(b.length - end, b.length - end + around).join("") : "";
  return { lead: (start > around ? "…" : "") + lead, removed: a.slice(start, a.length - end).join("").trim(), added: b.slice(start, b.length - end).join("").trim(), tail: tail.trimEnd() + (end > around ? "…" : "") };
}

/** One suggestion for each part. New points have no part, so they get a key of their own. */
export const keep = (items, item) => [...items.filter(old => old.key !== item.key), item].sort((a, b) => (a.part ?? 1000) - (b.part ?? 1000));
export const newKey = items => `new-${Math.max(0, ...items.filter(item => item.part == null).map(item => Number(item.key.slice(4)))) + 1}`;
export const toSend = items => items.map(({ part, want, why }) => ({ part, want, why: why || null }));

/** What the super admin still has to fill in for one suggestion, or null when it's ready. */
export function answerProblem(item, answer) {
  if (!answer || answer.agree == null) return "Choose Agree or Keep ours.";
  if (!answer.agree) return answer.reply.trim() ? null : "Say why you're keeping it.";
  if (item.part == null && !answer.heading.trim()) return "Give the new point a title.";
  if (!answer.text.trim()) return "Write the new wording.";
  return item.part != null && answer.text.trim() === item.oldText.trim() ? "Change the wording to match what you agreed." : null;
}
