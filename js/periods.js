// Days, weeks and months of the reports. Days are always yyyy-mm-dd.

import { prettyDate } from './format.js';

const DAY = 86400000;

const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Monday of the week of a day. */
const mondayOf = (day) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/** "2026-02-03" -> "2026-02-28" */
function endOfMonth(day) {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

const monthName = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const KINDS = {
  day: (day) => ({ first: day, last: day }),
  week: (day) => ({ first: mondayOf(day), last: addDays(mondayOf(day), 6) }),
  month: (day) => ({ first: `${day.slice(0, 7)}-01`, last: endOfMonth(day) }),
};

/** Periods of a kind ("day", "week" or "month") that have some of these days, in the same order. */
export function periodsOf(kind, days) {
  const periods = new Map(days.map((day) => [KINDS[kind](day).first, KINDS[kind](day)]));
  return [...periods.values()].map((period) => {
    const label = labelOf(kind, period);
    return { kind, ...period, label, shortLabel: shorten(label, period) };
  });
}

/** "12/01/2026 al 18/01/2026" -> "12/01 al 18/01/2026" */
const shorten = (label, { first, last }) =>
  first.slice(0, 4) === last.slice(0, 4) ? label.replace(/^(\d\d\/\d\d)\/\d{4} al /, '$1 al ') : label;

function labelOf(kind, { first, last }) {
  if (kind === 'day') return prettyDate(first);
  if (kind === 'month') return monthName.format(Date.parse(first));
  return `${prettyDate(first)} al ${prettyDate(last)}`;
}
