export const IST_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+05:30, no DST

export interface IstParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  dateKey: string; // YYYY-MM-DD in IST
}

/**
 * Extract calendar date & clock time components in Asia/Kolkata from a UTC Date.
 */
export function getIstParts(date: Date): IstParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, hour, minute, second, dateKey };
}

/**
 * Format a UTC Date for display in Asia/Kolkata.
 */
export function formatIst(
  date: Date,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  },
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIME_ZONE,
    ...options,
  }).format(date);
}

/**
 * True when the instant falls inside IST quiet hours: [22:00, 08:00).
 */
export function isQuietHoursIst(date: Date): boolean {
  const { hour } = getIstParts(date);
  return hour >= 22 || hour < 8;
}

/**
 * If inside quiet hours (22:00–08:00 IST), advance to the next 08:00:00 IST
 * (plus an optional small jitter/minute offset). Otherwise returns the input date.
 */
export function deferOutOfQuietHours(date: Date, minuteOffset = 0): Date {
  if (!isQuietHoursIst(date)) return new Date(date.getTime());

  const parts = getIstParts(date);
  let targetYear = parts.year;
  let targetMonth = parts.month;
  let targetDay = parts.day;

  if (parts.hour >= 22) {
    // Move to next calendar day in IST at 08:00
    const nextDayUtc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
    targetYear = nextDayUtc.getUTCFullYear();
    targetMonth = nextDayUtc.getUTCMonth() + 1;
    targetDay = nextDayUtc.getUTCDate();
  }

  const utcMs =
    Date.UTC(targetYear, targetMonth - 1, targetDay, 8, minuteOffset, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * True when `now` falls on the same IST calendar date as `deadline`.
 */
export function isDeadlineDayIst(now: Date, deadline: Date): boolean {
  return getIstParts(now).dateKey === getIstParts(deadline).dateKey;
}

/**
 * UTC bounds [startUtc, endUtc) for the IST calendar day containing `date`.
 */
export function getIstDayBoundsUtc(date: Date): { start: Date; end: Date } {
  const { year, month, day } = getIstParts(date);
  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return { start: new Date(startMs), end: new Date(endMs) };
}
