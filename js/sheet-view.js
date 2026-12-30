// Prints the route sheet: the browser saves it as a PDF.

import { clock, compact, duration, escapeHtml, joinParts, prettyDate } from './format.js';

const NO_DATA = '—';
/** Words of the file format -> as they read in the sheet. */
const STATUS = { entregado: 'Entregada', 'no entregado': 'No entregada' };

/** Opens the print window with the sheets. The title of the page is the name suggested for the file. */
export function printSheets(sheets, container) {
  container.innerHTML = sheets.map(sheetHtml).join('');
  const title = document.title;
  document.title = fileName(sheets);
  window.addEventListener('afterprint', () => (document.title = title), { once: true });
  window.print();
}

/** hoja-de-ruta-2026-01-14-a-2026-01-17-P123456 */
export function fileName(sheets) {
  const first = sheets.map((sheet) => sheet.firstDay).sort()[0];
  const last = sheets.map((sheet) => sheet.lastDay).sort().at(-1);
  const vehicle = sheets.length === 1 ? sheets[0].vehicle : 'varios';
  return joinParts(['hoja-de-ruta', first, last !== first && `a-${last}`, vehicle], '-')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-');
}

const datesOf = ({ firstDay, lastDay }) =>
  firstDay === lastDay ? prettyDate(firstDay) : `${prettyDate(firstDay)} al ${prettyDate(lastDay)}`;

const orDash = (text) => (text === '' || text == null ? NO_DATA : text);
const number = (n) => (n == null ? NO_DATA : compact(n));

/** The heading is inside the head of the table so that the browser repeats it on every page. */
function sheetHtml(sheet) {
  const field = (label, value) => `<div><small>${label}</small><b>${orDash(value)}</b></div>`;
  const kmTotal = `${compact(sheet.km)}${sheet.usesGps ? '<small>incluye GPS</small>' : ''}`;
  return `<table class="sheet">
    <colgroup><col><col><col><col><col><col><col><col><col></colgroup>
    <thead>
      <tr><td class="sheet__head" colspan="9">
        <header><h1>Hoja de ruta · ${datesOf(sheet)}</h1><b>Comercio 360</b></header>
        <div class="sheet__data">
          ${field(sheet.drivers.length > 1 ? 'Conductores' : 'Conductor', escapeHtml(sheet.drivers.join(', ')))}
          ${field('Licencia', escapeHtml(sheet.licenses.join(', ')))}
          ${field('Chapa', escapeHtml(sheet.vehicle))}
          ${field('Odómetro inicial', number(sheet.odometerStart))}
          ${field('Odómetro final', number(sheet.odometerEnd))}
        </div>
      </td></tr>
      <tr><th rowspan="2">Fecha</th><th rowspan="2">Origen</th><th rowspan="2">Destino</th><th colspan="2">Hora</th>
        <th rowspan="2">Tiempo</th><th colspan="2">Odómetro</th><th rowspan="2">Km</th></tr>
      <tr><th>Salida</th><th>Llegada</th><th>Salida</th><th>Llegada</th></tr>
    </thead>
    ${sheet.rows.map((row) => (row.trip ? gapHtml(row.gap) + tripHtml(row.trip, sheet) : looseRefuelHtml(row.refuel))).join('')}
    <tbody class="sheet__total">
      <tr>
        <td colspan="5">Total · ${sheet.trips} ${sheet.trips === 1 ? 'recorrido' : 'recorridos'}</td>
        <td class="number">${duration(sheet.minutes)}</td><td colspan="2"></td><td class="number">${kmTotal}</td>
      </tr>
      <tr><td class="sheet__summary" colspan="9">${summaryHtml(sheet)}</td></tr>
    </tbody>
  </table>`;
}

function tripHtml(trip, sheet) {
  const driver = sheet.drivers.length > 1 ? `<small>${escapeHtml(trip.driver)}</small>` : '';
  return `<tbody>
    <tr class="sheet__trip">
      <td>${prettyDate(trip.day)}${driver}</td>
      <td>${orDash(escapeHtml(trip.origin))}</td><td>${orDash(escapeHtml(trip.destination))}</td>
      <td class="number">${clock(trip.start)}</td><td class="number">${clock(trip.end)}</td>
      <td class="number">${duration(trip.minutes)}</td>
      <td class="number">${number(trip.odometerStart)}</td><td class="number">${number(trip.odometerEnd)}</td>
      <td class="number">${compact(trip.km)}${trip.isGps ? ' GPS' : ''}</td>
    </tr>
    ${trip.stops.map((stop) => (stop.kind === 'refuel' ? refuelHtml(stop, '') : stopHtml(stop))).join('')}
  </tbody>`;
}

function stopHtml(stop) {
  const isOrder = stop.kind === 'order';
  const name = isOrder ? joinParts([stop.platform, `orden ${stop.order}`]) : 'Otra parada';
  const failed = stop.status === 'no entregado' ? ' class="sheet__failed"' : '';
  return `<tr>
    <td class="number">${clock(stop.time)}</td>
    <td colspan="2">${escapeHtml(joinParts([name, stop.municipality]))}</td>
    <td colspan="2"${failed}>${STATUS[stop.status] ?? ''}</td>
    <td colspan="4">${escapeHtml(stop.note) || (isOrder ? '' : '<i>Sin explicación</i>')}</td>
  </tr>`;
}

function refuelHtml(refuel, day) {
  const odometer = refuel.odometer == null ? '' : `Odómetro ${compact(refuel.odometer)}`;
  return `<tr>
    <td class="number">${joinParts([day, refuel.hasTime && clock(refuel.time)], ' ')}</td>
    <td colspan="2">Combustible</td>
    <td colspan="2">${compact(refuel.liters)} L</td>
    <td colspan="4">${escapeHtml(joinParts([odometer, refuel.note]))}</td>
  </tr>`;
}

/** Refuelling without a trip being recorded. */
const looseRefuelHtml = (refuel) => `<tbody class="sheet__loose">${refuelHtml(refuel, prettyDate(refuel.day))}</tbody>`;

function gapHtml(gap) {
  if (!gap) return '';
  const text =
    gap.km > 0
      ? 'Kilómetros que no están en esta hoja'
      : 'Revisar el odómetro: marcaba menos al volver a salir';
  return `<tbody class="sheet__gap"><tr>
    <td colspan="8">${text} (terminó en ${compact(gap.from)} y salió con ${compact(gap.to)})</td>
    <td class="number">${compact(gap.km)}</td>
  </tr></tbody>`;
}

function summaryHtml(sheet) {
  const orders = joinParts(
    [
      `${sheet.delivered} ${sheet.delivered === 1 ? 'entregada' : 'entregadas'}`,
      sheet.notDelivered && `${sheet.notDelivered} no ${sheet.notDelivered === 1 ? 'entregada' : 'entregadas'}`,
    ],
    ', ',
  );
  return joinParts([
    `<b>Órdenes:</b> ${orders}`,
    `<b>Combustible:</b> ${compact(sheet.liters)} L`,
    sheet.outsideKm && `<b>Fuera de esta hoja:</b> ${compact(sheet.outsideKm)} km`,
  ]);
}
