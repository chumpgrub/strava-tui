import type { Units } from "./config.js";

/** "in 3h 12m" / "4m ago" style relative time. */
export function relativeTime(target: Date, now: Date): string {
  const diffS = Math.round((target.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffS);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const span = h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m` : `${abs}s`;
  return diffS >= 0 ? `in ${span}` : `${span} ago`;
}


/** Thousands separators with a fixed locale, so output is stable. */
export function grouped(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Distance in km or mi: one decimal place in lists, two (as Strava shows a ride's total) on request. */
export function distance(m: number, units: Units, decimals = 1): string {
  return units === "imperial" ? `${(m / 1609.344).toFixed(decimals)} mi` : `${(m / 1000).toFixed(decimals)} km`;
}

/** Distance in the configured unit (km or mi), as a number. */
export function distanceInUnit(m: number, units: Units): number {
  return units === "imperial" ? m / 1609.344 : m / 1000;
}

/** Elevation in the configured unit (m or ft), as a number. */
export function elevationInUnit(m: number, units: Units): number {
  return units === "imperial" ? m * 3.28084 : m;
}

/** Speed in the configured unit (km/h or mph), as a number. */
export function speedInUnit(mps: number, units: Units): number {
  return units === "imperial" ? mps * 2.236936 : mps * 3.6;
}

export function speedUnit(units: Units): string {
  return units === "imperial" ? "mph" : "km/h";
}

/** `H:MM:SS`, always with hours (a position within a ride). */
export function clock(totalS: number): string {
  const s = Math.max(0, Math.round(totalS));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function distanceUnit(units: Units): string {
  return units === "imperial" ? "mi" : "km";
}

export function elevation(m: number, units: Units): string {
  return `${grouped(elevationInUnit(m, units))} ${units === "imperial" ? "ft" : "m"}`;
}

export function speed(mps: number, units: Units): string {
  return `${speedInUnit(mps, units).toFixed(1)} ${speedUnit(units)}`;
}

/** `H:MM:SS`, or `M:SS` under an hour. */
export function duration(totalS: number): string {
  const s = Math.max(0, Math.round(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export interface LocalDate {
  year: number;
  month: number; // 1-12
  day: number;
}

/**
 * Strava's `start_date_local` is wall-clock time with a misleading `Z`; read
 * its components as-is, never through a timezone conversion.
 */
export function parseLocalDate(startDateLocal: string): LocalDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDateLocal);
  if (!m) throw new Error(`Unexpected date: ${startDateLocal}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Today's date in the machine's local timezone. */
export function localToday(now: Date): LocalDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/** Days since 1970-01-01 for a calendar date (timezone-free arithmetic). */
export function dayNumber(d: LocalDate): number {
  return Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);
}

export function fromDayNumber(n: number): LocalDate {
  const t = new Date(n * 86_400_000);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `Mon 24 Nov` in the current year, `24 Nov 2025` otherwise. */
export function rideDate(startDateLocal: string, now: Date): string {
  const d = parseLocalDate(startDateLocal);
  const month = MONTHS[d.month - 1];
  if (d.year !== now.getFullYear()) return `${d.day} ${month} ${d.year}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()];
  return `${weekday} ${d.day} ${month}`;
}
