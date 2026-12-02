/** Décalage (minutes) d'un fuseau IANA à un instant donné, via Intl (aucune base de fuseaux embarquée). */
export function offsetMinutesAt(timeZone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** Heure locale « AAAA-MM-JJ » + « HH:MM » dans un fuseau → instant UTC (ms). null si la saisie est invalide. */
export function zonedToUtcMs(date: string, time: string, timeZone: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time || '12:00');
  if (!d || !t) return null;
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [number, number, number, number, number];
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) return null;
  const naive = Date.UTC(y, mo - 1, da, h, mi);
  const check = new Date(naive);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== da) return null;
  // Deux passes pour les changements d'heure (fuseaux européens).
  let utc = naive - offsetMinutesAt(timeZone, naive) * 60000;
  utc = naive - offsetMinutesAt(timeZone, utc) * 60000;
  return utc;
}

/** Date du jour dans un fuseau, au format AAAA-MM-JJ. */
export function todayIn(timeZone: string, nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

/** Ajoute des jours à une date AAAA-MM-JJ (calendrier civil). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Instant UTC (ms) → date « AAAA-MM-JJ » et heure « HH:MM » locales dans un fuseau (parité Dart). */
export function zonedFromUtcMs(utcMs: number, timeZone: string): { date: string; time: string } {
  const local = new Date(utcMs + offsetMinutesAt(timeZone, utcMs) * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}
