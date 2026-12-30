// Text shown to the user: dates, numbers and safe HTML.

const pad2 = (n) => String(n).padStart(2, '0');

/** Local day of a moment, as yyyy-mm-dd. */
export function dayOf(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** yyyy-mm-dd -> dd/mm/yyyy */
export const prettyDate = (day) => day.split('-').reverse().join('/');

export function clock(time) {
  if (!time) return '—';
  const d = new Date(time);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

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
