// All days are UTC. ISO strings sort correctly, so ranges work in database queries.
export const isoDay = (d = new Date()) => d.toISOString().slice(0, 10);

/** First day of the period that contains `d`: today, this week (from Monday) or this month. */
export function periodStart(period, d = new Date()) {
  if (period === 'week') {
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return isoDay(monday);
  }
  if (period === 'month') return isoDay(d).slice(0, 8) + '01';
  return isoDay(d);
}

export function daysAgo(n, d = new Date()) {
  const x = new Date(d);
  x.setUTCDate(d.getUTCDate() - n);
  return isoDay(x);
}
