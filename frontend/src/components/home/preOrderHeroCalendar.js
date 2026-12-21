export function buildHeroCalendar(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const part = type => Number(parts.find(p => p.type === type).value);
  const date = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
  const days = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(date.getTime() + (i + 1) * 86400000);
    return { date: d.getUTCDate(), label: d.toLocaleDateString("en-GB", {weekday:"short",timeZone:"UTC"}), month: d.toLocaleDateString("en-GB",{month:"long",timeZone:"UTC"}), weekend: [0,6].includes(d.getUTCDay()) };
  });
  const available = days.map((d,i) => d.weekend ? -1 : i).filter(i => i >= 0);
  const selected = available[1] ?? available[0];
  const month = days[0].month === days[4].month ? days[0].month : days[0].month.slice(0,3)+" – "+days[4].month.slice(0,3);
  return {days,selected,month};
}
