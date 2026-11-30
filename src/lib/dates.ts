/**
 * Local calendar arithmetic with an explicit UTC offset.
 *
 * The bar's JavaScript runtime does not promise to know the device's time zone, so the app reads the offset once
 * from `GET /api/time` and does all local-date math here. Days are counted as whole days since 1970-01-01 in local
 * time ("day numbers"), which makes "yesterday" a plain `day - 1` with no DST surprises.
 */

export const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** Brushings before this local hour count as the morning slot, from it on as the evening slot. */
export const EVENING_HOUR = 14;

export const MORNING = 1;
export const EVENING = 2;
export type Slot = typeof MORNING | typeof EVENING;

/** Local day number for a UTC timestamp and an offset east of UTC in minutes (Berlin in winter: 60). */
export function localDay(nowMs: number, offsetMin: number): number {
  return Math.floor((nowMs + offsetMin * MINUTE_MS) / DAY_MS);
}

/** Local hour 0–23. */
export function localHour(nowMs: number, offsetMin: number): number {
  const msIntoDay = (((nowMs + offsetMin * MINUTE_MS) % DAY_MS) + DAY_MS) % DAY_MS;
  return Math.floor(msIntoDay / 3_600_000);
}

/** Which brushing slot a moment belongs to. */
export function slotAt(nowMs: number, offsetMin: number): Slot {
  return localHour(nowMs, offsetMin) < EVENING_HOUR ? MORNING : EVENING;
}

/**
 * The offset in minutes from an ISO timestamp such as "2026-11-30T20:18:08+01:00" (what `GET /api/time` returns).
 * Returns null when the text carries no offset.
 */
export function parseOffset(iso: string): number | null {
  if (/Z$/.test(iso)) return 0;
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === "-" ? -minutes : minutes;
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "2026-12-03" for a day number. */
export function isoDate(day: number): string {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Dec 2026" for "2026-12-03"; the input unchanged when it is not a date. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : iso;
}
