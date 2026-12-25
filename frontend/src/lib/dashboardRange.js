const iso = date => date.toISOString().slice(0, 10);
const shift = (day, by) => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - by); return iso(date); };
// The 1st of the month `back` months before `day`.
const monthStart = (day, back) => { const [year, month] = day.split("-").map(Number); return iso(new Date(Date.UTC(year, month - 1 - back, 1))); };

/** The dates of a dashboard period, and the dates to compare it with. A month is compared with the month before, up to the same day. */
export function dashboardRange(key, today, days = 0) {
  if (key === "month") {
    const from = monthStart(today, 0), previousFrom = monthStart(today, 1), sameDay = `${previousFrom.slice(0, 8)}${today.slice(8)}`, previousEnd = shift(from, 1);
    return { from, to: today, previousFrom, previousTo: sameDay < previousEnd ? sameDay : previousEnd };
  }
  if (key === "lastMonth") {
    const from = monthStart(today, 1);
    return { from, to: shift(monthStart(today, 0), 1), previousFrom: monthStart(today, 2), previousTo: shift(from, 1) };
  }
  const to = shift(today, key === "yesterday" ? 1 : 0), from = shift(to, days), previousTo = shift(from, 1);
  return { from, to, previousFrom: shift(previousTo, days), previousTo };
}
