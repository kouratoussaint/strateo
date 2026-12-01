import { AnalyticsInputError, type Period } from './types.ts';

/**
 * Calendrier en arithmétique entière pure (algorithme « days_from_civil » de H. Hinnant) :
 * aucun recours aux bibliothèques de dates, donc résultats identiques en Dart et TypeScript.
 */
export const DAY_MS = 86_400_000;
export const MIN_YEAR = 1970;
export const MAX_YEAR = 9999;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Division entière arrondie vers −∞ (b > 0). */
export function floorDiv(a: number, b: number): number {
  const r = ((a % b) + b) % b;
  return (a - r) / b;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}

/** Nombre de jours depuis le 1970-01-01 (années 1970 à 9999). */
export function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = floorDiv(y, 400);
  const yoe = y - era * 400;
  const mp = month > 2 ? month - 3 : month + 9;
  const doy = floorDiv(153 * mp + 2, 5) + day - 1;
  const doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Jour (depuis 1970-01-01) d'une date AAAA-MM-JJ ; lève une erreur si la date est invalide. */
export function parseDay(value: string): number {
  const m = DATE_RE.exec(value);
  if (m === null) throw new AnalyticsInputError(`date invalide : ${value}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < MIN_YEAR || y > MAX_YEAR || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) {
    throw new AnalyticsInputError(`date invalide : ${value}`);
  }
  return daysFromCivil(y, mo, d);
}

export interface ResolvedPeriod {
  readonly startDay: number;
  readonly endDay: number;
  readonly days: number;
}

/** Période inclusive ; lève une erreur si fin < début. */
export function resolvePeriod(period: Period): ResolvedPeriod {
  const startDay = parseDay(period.start);
  const endDay = parseDay(period.end);
  if (endDay < startDay) throw new AnalyticsInputError(`période invalide : ${period.start} > ${period.end}`);
  return { startDay, endDay, days: endDay - startDay + 1 };
}

/** Durée inclusive en jours. */
export function periodDays(period: Period): number {
  return resolvePeriod(period).days;
}

export function checkOffset(offsetMinutes: number): void {
  if (!Number.isInteger(offsetMinutes) || offsetMinutes < -720 || offsetMinutes > 840) {
    throw new AnalyticsInputError(`décalage horaire invalide : ${offsetMinutes}`);
  }
}

/** Jour local (depuis 1970-01-01) d'un horodatage UTC en millisecondes. */
export function localDay(ms: number, offsetMinutes: number): number {
  return floorDiv(ms + offsetMinutes * 60_000, DAY_MS);
}

/** Heure locale 0–23. */
export function localHour(ms: number, offsetMinutes: number): number {
  const local = ms + offsetMinutes * 60_000;
  return floorDiv(local - floorDiv(local, DAY_MS) * DAY_MS, 3_600_000);
}

/** Jour de la semaine ISO : lundi = 0 … dimanche = 6 (le 1970-01-01 était un jeudi). */
export function weekdayIndex(day: number): number {
  return ((day % 7) + 7 + 3) % 7;
}
