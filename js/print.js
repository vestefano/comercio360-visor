// Prints documents that are only seen on paper or in a PDF: the route sheet and the report.

import { joinParts } from './format.js';

const container = document.getElementById('print');

/**
 * Opens the print window, where the browser saves the document as a PDF called `name`.
 * footer: text at the bottom left of every page; prepare(container) runs once the document is in the page.
 */
export function printDocument({ html, name, footer = '', prepare = () => {} }) {
  container.innerHTML = html;
  document.documentElement.style.setProperty('--print-footer', JSON.stringify(footer));
  prepare(container);
  const title = document.title;
  document.title = name;
  window.addEventListener('afterprint', () => (document.title = title), { once: true });
  window.print();
}

/** Joins the parts in a name without accents, spaces or signs. */
export const fileNameOf = (...parts) =>
  joinParts(parts, '-')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-');

/** "2026-01-14" or "2026-01-14-a-2026-01-17" */
export const daysInName = (first, last) => (first === last ? first : `${first}-a-${last}`);
