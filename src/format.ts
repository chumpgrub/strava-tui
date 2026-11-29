/** "in 3h 12m" / "4m ago" style relative time. */
export function relativeTime(target: Date, now: Date): string {
  const diffS = Math.round((target.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffS);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const span = h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m` : `${abs}s`;
  return diffS >= 0 ? `in ${span}` : `${span} ago`;
}
