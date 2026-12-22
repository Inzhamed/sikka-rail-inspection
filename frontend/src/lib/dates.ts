import { format, formatDistanceToNow } from "date-fns";

const DAY = 24 * 3600 * 1000;

export const formatDate = (iso: string): string => format(new Date(iso), "d MMM yyyy");
export const formatDateTime = (iso: string): string => format(new Date(iso), "d MMM yyyy, HH:mm");
export const relativeTime = (iso: string): string => formatDistanceToNow(new Date(iso), { addSuffix: true });
export const isWithinDays = (iso: string, days: number, now = Date.now()): boolean =>
  new Date(iso).getTime() > now - days * DAY;

/** Whole days since the snapshot was made. Never negative, in case the visitor's clock is behind. */
export const daysSince = (anchor: string, now = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(anchor)) / DAY));

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Copy of a JSON value with every date in it moved by a number of days. */
export function shiftDates<T>(value: T, days: number): T {
  if (typeof value === "string") {
    return (ISO_DATE_TIME.test(value) ? new Date(Date.parse(value) + days * DAY).toISOString() : value) as T;
  }
  if (Array.isArray(value)) return value.map((item) => shiftDates(item, days)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shiftDates(item, days)])) as T;
  }
  return value;
}
