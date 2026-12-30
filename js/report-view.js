// Prints the report: the browser saves it as a PDF.

import { clock, compact, dayOf, decimal, duration, escapeHtml, joinParts, prettyDate } from './format.js';
import { toX, toY } from './geo.js';
import { fitView, MapPainter } from './map-painter.js';
import { driverOf, odometerKm } from './report.js';
import { daysInName, fileNameOf, printDocument } from './print.js';
import { LIGHT } from './theme.js';

const NO_DATA = '—';
const MAP = { width: 1040, height: 640, ratio: 2 };
/** Paler streets than on the screen, so that the tracks stand out on paper. */
const PALETTE = { ...LIGHT, streets: ['#cfcabd', '#dfdcd3', '#e9e7e1', '#9fbdd0'] };
const DOTS = { delivered: '#2f9e4c', failed: '#d8352b' };

const TITLES = { day: 'Informe del', week: 'Informe de la semana del', month: 'Informe de' };

/** streets: what the map shows below the tracks, or null to leave the map out. */
export function printReport(report, streets) {
  const { period, vehicle, driver } = report;
  const title = `${TITLES[period.kind]} ${period.label}`;
  printDocument({
    html: reportHtml(report, title, Boolean(streets)),
    name: fileNameOf('informe', daysInName(period.first, period.last), vehicle, driver),
    footer: joinParts([title, vehicle, driver]),
    prepare: (container) => {
      const canvas = container.querySelector('canvas');
      if (canvas) drawMap(canvas, report.trips, streets);
    },
  });
}

function reportHtml(report, title, withMap) {
  const { period, vehicle, driver, trips, vehicles, drivers, days } = report;
  return `<article class="report">
    <header class="paper__title"><h1>${title}</h1><b>Comercio 360</b></header>
    <p class="report__scope">${joinParts([
      `Vehículo: <b>${escapeHtml(vehicle) || 'todos'}</b>`,
      `Chofer: <b>${escapeHtml(driver) || 'todos'}</b>`,
      `Hecho el ${prettyDate(dayOf(Date.now()))} con los archivos cargados: ${count(trips.length, 'recorrido')} en ${count(days.length, 'día')}`,
    ])}</p>
    ${figuresHtml(report)}
    ${section('Por vehículo', totalsTable('Vehículo', vehicles, true))}
    ${consumptionNote(report)}
    ${drivers.length > 1 ? section('Por chofer', totalsTable('Chofer', drivers)) : ''}
    ${
      period.kind === 'day'
        ? section('Recorridos', tripsTable(trips))
        : section('Por día', totalsTable('Día', days.map((day) => ({ ...day, name: prettyDate(day.name) }))))
    }
    ${section('Para revisar', issuesTable(report.issues))}
    ${section('Combustible', refuelsTable(report.refuels))}
    ${withMap && trips.some((trip) => trip.line.length) ? mapHtml() : ''}
  </article>`;
}

const count = (n, name) => `${n} ${name}${n === 1 ? '' : 's'}`;
const orDash = (n, text) => (n == null ? NO_DATA : text(n));
const orBlank = (n, text = String) => (n ? text(n) : '');
/** From here on, minutes do not matter: "41 h" instead of "41 h 12 min". */
const hours = (minutes) => (minutes < 600 ? duration(Math.round(minutes)) : `${Math.round(minutes / 60)} h`);

const section = (title, content) => (content ? `<section><h2>${title}</h2>${content}</section>` : '');

/** columns: [title, html of the cell, whether it is a number]. Without rows there is no table. */
function table(columns, rows, footer) {
  if (!rows.length) return '';
  const cells = (row) =>
    columns.map(([, cell, isNumber]) => `<td${isNumber ? ' class="number"' : ''}>${cell(row)}</td>`).join('');
  return `<table class="paper__table">
    <thead><tr>${columns.map(([title]) => `<th>${title}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${cells(row)}</tr>`).join('')}</tbody>
    ${footer ? `<tbody class="paper__total"><tr>${cells(footer)}</tr></tbody>` : ''}
  </table>`;
}

function figuresHtml({ totals, unfinished }) {
  const attempts = totals.delivered + totals.notDelivered;
  const figure = (value, label, detail = '') =>
    `<div><b>${value}</b><span>${label}</span>${detail && `<small>${detail}</small>`}</div>`;
  return `<div class="report__figures">
    ${figure(`${decimal(totals.km)} km`, 'recorridos según el GPS', odometerDetail(totals))}
    ${figure(totals.trips, totals.trips === 1 ? 'recorrido' : 'recorridos', joinParts([
      hours(totals.minutes),
      unfinished && `${unfinished} sin terminar`,
    ]))}
    ${figure(
      attempts ? `${totals.delivered} de ${attempts}` : NO_DATA,
      'órdenes entregadas',
      joinParts([attempts && `${Math.round((totals.delivered / attempts) * 100)} %`, orBlank(totals.pending, (n) => `${n} sin marcar`)]),
    )}
    ${figure(`${compact(totals.liters)} L`, 'de combustible cargado')}
    ${
      totals.plannedKm == null
        ? ''
        : figure(`${decimal(totals.plannedKm)} km`, 'planificados', `${decimal(totals.kmWithPlan)} km hechos en esos recorridos`)
    }
  </div>`;
}

function odometerDetail({ odometerKm: km, unmeasured }) {
  if (km == null) return 'sin odómetro';
  return `${compact(km)} km por odómetro${unmeasured ? `, sin contar ${count(unmeasured, 'recorrido')}` : ''}`;
}

function totalsTable(name, rows, byVehicle = false) {
  const columns = [
    [name, (row) => escapeHtml(row.name)],
    ['Recorridos', (row) => row.trips, true],
    ['Tiempo', (row) => hours(row.minutes), true],
    ['Km GPS', (row) => decimal(row.km), true],
    ['Km odómetro', (row) => orDash(row.odometerKm, compact) + (row.odometerKm != null && row.unmeasured ? ' *' : ''), true],
    ['Km planificados', (row) => orDash(row.plannedKm, decimal), true],
    ['Entregadas', (row) => orBlank(row.delivered), true],
    ['No entregadas', (row) => orBlank(row.notDelivered), true],
    ['Sin marcar', (row) => orBlank(row.pending), true],
    ['Combustible', (row) => orBlank(row.liters, (liters) => `${compact(liters)} L`), true],
  ];
  if (byVehicle) {
    columns.push(
      ['Km sin registrar', (row) => orBlank(row.unrecordedKm, compact), true],
      ['Km por litro', (row) => orDash(row.kmPerLiter, decimal), true],
    );
  }
  const partial = rows.some((row) => row.odometerKm != null && row.unmeasured);
  return (
    table(columns, rows) +
    (partial && rows.length ? '<p class="report__note">* Falta el odómetro de algún recorrido.</p>' : '')
  );
}

function consumptionNote({ driver, vehicles }) {
  if (driver || !vehicles.some((row) => row.liters)) return '';
  return `<p class="report__note">Km por litro: aproximado, entre la primera y la última carga del período con odómetro anotado. Hacen falta al menos dos.</p>`;
}

function tripsTable(trips) {
  const results = ({ data }) => data.paradas.filter((stop) => stop.tipo === 'orden');
  return table(
    [
      ['Salida', ({ data }) => clock(data.inicio), true],
      ['Llegada', (trip) => (trip.data.fin ? clock(trip.end) : 'en curso'), true],
      ['Vehículo', ({ data }) => escapeHtml(data.vehiculo)],
      ['Chofer', ({ data }) => escapeHtml(driverOf(data.chofer))],
      ['Motivo', (trip) => escapeHtml(trip.data.motivo) || (trip.plans.length || results(trip).length ? 'Entregas' : 'Recorrido libre')],
      ['Km GPS', (trip) => decimal(trip.km), true],
      ['Km odómetro', (trip) => orDash(odometerKm(trip), compact), true],
      ['Entregadas', (trip) => orBlank(results(trip).filter((stop) => stop.estado === 'entregado').length), true],
      ['No entregadas', (trip) => orBlank(results(trip).filter((stop) => stop.estado === 'no entregado').length), true],
    ],
    trips,
  );
}

const ISSUES = {
  failed: ({ stop }) => ['Orden no entregada', joinParts([stop.plataforma, `orden ${stop.orden}`, stop.nota || 'sin motivo'])],
  pending: ({ stop, visited }) => [
    'Orden sin marcar',
    joinParts([stop.plataforma, `orden ${stop.pedido}`, stop.municipio, visited && 'el vehículo paró junto a ella']),
  ],
  offRoute: ({ stop, address }) => [
    'Parada fuera de ruta',
    joinParts([address, stop.minutes && duration(stop.minutes), stop.title !== 'Parada sin marcar' && stop.title]),
  ],
  gap: ({ gap }) =>
    gap.km > 0
      ? ['Km sin registrar', `${compact(gap.km)} km: el recorrido anterior terminó en ${compact(gap.from)} y este salió con ${compact(gap.to)}`]
      : ['Revisar el odómetro', `Terminó en ${compact(gap.from)} y volvió a salir con ${compact(gap.to)}`],
};

function issuesTable(issues) {
  return table(
    [
      ['Fecha', ({ time }) => `${prettyDate(dayOf(time))} ${clock(time)}`],
      ['Vehículo', ({ trip }) => escapeHtml(trip.data.vehiculo)],
      ['Chofer', ({ trip }) => escapeHtml(driverOf(trip.data.chofer))],
      ['Qué pasó', (issue) => `<b>${issue.text[0]}</b>`],
      ['Detalle', (issue) => escapeHtml(issue.text[1])],
    ],
    issues.map((issue) => ({ ...issue, text: ISSUES[issue.kind](issue) })),
  );
}

function refuelsTable(refuels) {
  return table(
    [
      ['Fecha', (refuel) => joinParts([prettyDate(refuel.fecha), refuel.hora && clock(refuel.hora)], ' ')],
      ['Vehículo', (refuel) => escapeHtml(refuel.vehiculo)],
      ['Chofer', (refuel) => escapeHtml(driverOf(refuel.chofer))],
      ['Litros', (refuel) => compact(refuel.litros), true],
      ['Odómetro', (refuel) => orDash(refuel.odometro, compact), true],
      ['Nota', (refuel) => escapeHtml(refuel.nota)],
    ],
    refuels,
  );
}

const mapHtml = () => `<section class="report__map"><h2>Mapa</h2>
    <canvas></canvas>
    <p class="report__note">
      <i style="background:${PALETTE.track}"></i>Recorrido
      <i style="background:${DOTS.delivered}"></i>Orden entregada
      <i style="background:${DOTS.failed}"></i>Orden no entregada
      · © colaboradores de OpenStreetMap
    </p>
  </section>`;

function drawMap(canvas, trips, streets) {
  canvas.width = MAP.width * MAP.ratio;
  canvas.height = MAP.height * MAP.ratio;
  const context = canvas.getContext('2d');
  context.setTransform(MAP.ratio, 0, 0, MAP.ratio, 0, 0);
  const view = fitView(trips.flatMap((trip) => trip.line), MAP.width, MAP.height);
  const painter = new MapPainter(context, { ...MAP, view }, PALETTE);
  painter.streets(streets);
  for (const trip of trips) painter.track(trip.line, { width: 2.5, opacity: 0.75 });
  // these have a place even when the driver marked them without GPS signal
  const orders = trips.flatMap((trip) => trip.stops).filter((stop) => stop.color === 'green' && !stop.unconfirmed);
  // the failed ones on top
  for (const stop of orders.sort((a, b) => a.failed - b.failed)) {
    painter.dot(toX(stop.lon), toY(stop.lat), stop.failed ? DOTS.failed : DOTS.delivered);
  }
}
