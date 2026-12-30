// Text shown to the user: dates, numbers and safe HTML.

const HOUR = 3600000;

/** Every time is shown as it was in Cuba, wherever this computer is. "sv" writes 2026-01-14 07:20. */
const cuba = new Intl.DateTimeFormat('sv', {
  timeZone: 'America/Havana',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Day of a moment, as yyyy-mm-dd. */
export const dayOf = (time) => cuba.format(time).slice(0, 10);

/** yyyy-mm-dd -> the moment when it was noon. */
export function noonOf(day) {
  const time = Date.parse(`${day}T12:00:00Z`);
  return time + (12 - Number(cuba.format(time).slice(11, 13))) * HOUR;
}

/** yyyy-mm-dd -> dd/mm/yyyy */
export const prettyDate = (day) => day.split('-').reverse().join('/');

export const clock = (time) => (time ? cuba.format(time).slice(11) : '—');

export const decimal = (n, digits = 1) => Number(n).toFixed(digits).replace('.', ',');

/** Without decimals when the number is whole. */
export const compact = (n) => decimal(n, n % 1 ? 1 : 0);

export function duration(minutes) {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;
}

export const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Joins only the parts that have something to say. */
export const joinParts = (parts, separator = ' · ') => parts.filter(Boolean).join(separator);
