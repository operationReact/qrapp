/* An agreement is plain text. A line like "3. What we do" starts a part, and lines starting with "- " are points. */
const HEADING = /^(\d{1,2})\.\s+(\S.{0,90})$/;
const isHeading = line => HEADING.test(line) && !line.endsWith(".");

/** The words before the first part, and each part with its name and text. */
export function clausesOf(body) {
  const intro = [], clauses = [];
  for (const line of String(body || "").replace(/\r\n/g, "\n").split("\n")) {
    if (isHeading(line.trimEnd())) clauses.push({ title: line.trimEnd().match(HEADING)[2], lines: [] });
    else (clauses.at(-1)?.lines || intro).push(line);
  }
  return { intro: intro.join("\n").trim(), clauses: clauses.map(({ title, lines }) => ({ title, text: lines.join("\n").trim() })) };
}
/** Back to plain text, numbered in order. */
export const bodyOf = ({ intro, clauses }) => [intro, ...clauses.map((clause, n) => `${n + 1}. ${clause.title.trim()}\n${clause.text.trim()}`)].filter(Boolean).join("\n\n");
/** A name the heading rule can read again: one line, short, and without a full stop at the end. */
export const titleProblem = title => { const name = title.trim(); return !name ? "Give this part a name." : name.length > 90 ? "Use a shorter name." : name.endsWith(".") ? "Leave out the full stop at the end." : ""; };

const EXAMPLE = /^- (.+?): making cost (Rs [\d,.]+), expected profit (\d+%)\. (Your|The Operator's) profit is (Rs [\d,.]+)\. The final amount credited to (you|the Operator) is (Rs [\d,.]+)\.$/;
/** What each line is, so it can be shown as what it is. No word is left out. */
export function blocksOf(text) {
  const blocks = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim(), last = blocks.at(-1);
    if (!line) continue;
    const example = line.match(EXAMPLE);
    if (example) { const [, name, making, percent, whose, profit, to, credited] = example, row = { name, making, percent, whose: whose.replace("The ", ""), profit, to, credited }; if (last?.type === "examples") last.rows.push(row); else blocks.push({ type: "examples", rows: [row] }); }
    else if (line.startsWith("- ")) { if (last?.type === "points") last.items.push(line.slice(2)); else blocks.push({ type: "points", items: [line.slice(2)] }); }
    else blocks.push({ type: line.includes(" + ") && line.length < 70 && !/[.:;,]$/.test(line) ? "sum" : "words", text: line });
  }
  return blocks;
}
