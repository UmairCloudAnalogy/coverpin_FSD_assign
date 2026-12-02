/**
 * Calendar-date helpers.
 *
 * All business dates (project start, filed/approved dates, estimates) are
 * calendar dates with no time-of-day. Internally they are represented as an
 * integer "day number" (days since 1970-01-01, UTC) so arithmetic is exact and
 * immune to DST / server timezone. They cross the API boundary as ISO
 * `YYYY-MM-DD` strings and are stored in Postgres `DATE` columns.
 */
export type DayNumber = number;

const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function isoToDay(iso: string): DayNumber {
  if (!isIsoDate(iso)) throw new RangeError(`Invalid calendar date '${iso}', expected YYYY-MM-DD`);
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

export function dayToIso(day: DayNumber): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Prisma returns @db.Date columns as Date at 00:00 UTC; read the UTC components. */
export function dateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dateToDay(date: Date): DayNumber {
  return Math.floor(date.getTime() / MS_PER_DAY);
}

/** Convert an ISO calendar date into the Date Prisma expects for a @db.Date column. */
export function isoToDbDate(iso: string): Date {
  return new Date(isoToDay(iso) * MS_PER_DAY);
}

export function addDays(iso: string, days: number): string {
  return dayToIso(isoToDay(iso) + days);
}

export function diffDays(laterIso: string, earlierIso: string): number {
  return isoToDay(laterIso) - isoToDay(earlierIso);
}

/** "Today" as a calendar date in the given IANA timezone (business timezone, not server tz). */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
