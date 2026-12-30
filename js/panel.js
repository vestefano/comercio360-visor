// HTML of the side panel: list of trips and details of what is chosen.

import { clock, compact, dayOf, decimal, duration, escapeHtml, joinParts, prettyDate } from './format.js';
import { chosenTrips, state, visibleRefuels, visibleTrips } from './state.js';

const OFF_ROUTE_TEXT = 'fuera de la ruta planificada';

/** First option (no filter) followed by [value, text] pairs. */
export const optionsHtml = (all, options) =>
  [['', all], ...options]
    .map(([value, text]) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`)
    .join('');

export function tripListHtml() {
  const trips = visibleTrips();
  const items = trips.map((trip) => {
    const { data } = trip;
    const day = state.filter.day ? '' : `${prettyDate(data.fecha)} · `;
    const mark = data.fin
      ? `<input type="checkbox" data-mark="${trip.key}" aria-label="Incluir en la hoja de ruta"${state.marked.has(trip.key) ? ' checked' : ''}>`
      : '';
    return `<div class="trip-row">${mark}<button type="button" class="trip" data-trip="${trip.key}" aria-pressed="${trip === state.selected}">
      <b>${escapeHtml(tripName(trip))}</b> · ${decimal(trip.km)} km<br>
      <small>${day}${clock(data.inicio)} a ${clock(trip.end)} · ${escapeHtml(data.vehiculo)} · ${escapeHtml(data.chofer)}</small>
    </button></div>`;
  });
  if (trips.length > 1 && state.selected) {
    items.push('<button type="button" class="trip" data-trip=""><b>Ver todos juntos</b></button>');
  }
  return items.join('');
}

function tripName({ data, plans }) {
  if (data.motivo) return data.motivo;
  const hasOrders = plans.length || data.paradas.some((stop) => stop.tipo === 'orden');
  return hasOrders ? 'Entregas' : 'Recorrido libre';
}

export function detailsHtml() {
  const refuels = visibleRefuels();
  return [
    state.selected ? tripSummaryHtml(state.selected) : totalsHtml(visibleTrips(), refuels),
    stopsHtml(chosenTrips()),
    pendingOrdersHtml(chosenTrips()),
    state.selected ? '' : refuelsHtml(refuels),
  ].join('');
}

export function popupHtml(stop) {
  const lines = [
    clock(stop.time),
    escapeHtml(stop.text),
    stop.minutes && `${duration(stop.minutes)} parado`,
    stop.color === 'red' && OFF_ROUTE_TEXT,
  ];
  return `<b>${escapeHtml(stop.title)}</b><br>${joinParts(lines, '<br>')}`;
}

const figure = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;

function totalsHtml(trips, refuels) {
  const { day, vehicle } = state.filter;
  const km = trips.reduce((sum, trip) => sum + trip.km, 0);
  const liters = refuels.reduce((sum, refuel) => sum + refuel.litros, 0);
  const title = joinParts([day ? prettyDate(day) : 'Todas las fechas', escapeHtml(vehicle)]);
  return `<h2>${title}</h2><div class="figures">
    ${figure(`${decimal(km)} km`, 'por GPS')}
    ${figure(trips.length, trips.length === 1 ? 'recorrido' : 'recorridos')}
    ${figure(`${compact(liters)} L`, 'de combustible')}
  </div>`;
}

function tripSummaryHtml(trip) {
  const { data, end } = trip;
  const { odometro_inicio: from, odometro_fin: to } = data;
  const plannedKm = trip.plans.reduce((sum, plan) => sum + plan.km_plan, 0);
  const endDay = dayOf(end) === data.fecha ? '' : ` del ${prettyDate(dayOf(end))}`;
  const lines = [
    `${prettyDate(data.fecha)}, ${clock(data.inicio)} a ${clock(end)}${endDay} · ${duration((end - data.inicio) / 60000)}`,
    from == null ? 'Sin odómetro' : `Odómetro: ${compact(from)}${to == null ? '' : ` a ${compact(to)}`}`,
  ];
  if (!data.fin) {
    const sent = trip.sentAt ? ` cuando se envió, a las ${clock(trip.sentAt)}` : '';
    lines.push(`<b>Recorrido parcial</b>: seguía en curso${sent}`);
  }
  if (trip.longestGap > 10) {
    lines.push(`<small>Hubo un corte de GPS de ${duration(trip.longestGap)}; ahí la distancia es en línea recta.</small>`);
  }
  return `<h2>${escapeHtml(data.chofer)} · ${escapeHtml(data.vehiculo)}</h2><div class="figures">
    ${figure(`${decimal(trip.km)} km`, 'por GPS')}
    ${from != null && to != null ? figure(`${compact(to - from)} km`, 'por odómetro') : ''}
    ${plannedKm ? figure(`${decimal(plannedKm)} km`, 'planificados') : ''}
  </div><p>${lines.join('<br>')}</p>`;
}

function stopsHtml(trips) {
  const withStops = trips.filter((trip) => trip.stops.length);
  if (!withStops.length) return '';
  const tables = withStops.map((trip) => {
    const { data } = trip;
    const heading = trips.length > 1 ? `<small>${clock(data.inicio)} · ${escapeHtml(data.vehiculo)}</small>` : '';
    return `${heading}<table>${trip.stops.map((stop) => stopRowHtml(trip, stop)).join('')}</table>`;
  });
  return `<h2>Paradas</h2>${tables.join('')}`;
}

function stopRowHtml(trip, stop) {
  const details = joinParts([
    escapeHtml(stop.text),
    stop.color === 'red' && OFF_ROUTE_TEXT,
    stop.minutes && `${duration(stop.minutes)} parado`,
  ]);
  return `<tr data-trip="${trip.key}" data-stop="${stop.number}">
    <td><span class="ball ball--${stop.color}">${stop.label}</span></td>
    <td>${escapeHtml(stop.title)}<br><small>${details}</small></td>
    <td>${clock(stop.time)}</td>
  </tr>`;
}

function pendingOrdersHtml(trips) {
  const pending = trips.flatMap((trip) => trip.plans.flatMap((plan) => plan.paradas.filter((stop) => !stop.entrega)));
  if (!pending.length) return '';
  const rows = pending.map(
    (stop) => `<tr>
      <td><span class="ball ball--missing">${escapeHtml(stop.n)}</span></td>
      <td>${escapeHtml(stop.pedido)} · ${escapeHtml(stop.municipio)}</td>
    </tr>`,
  );
  return `<h2>Órdenes sin marcar</h2><table>${rows.join('')}</table>`;
}

function refuelsHtml(refuels) {
  if (!refuels.length) return '';
  const rows = refuels.map((refuel) => {
    const details = joinParts([
      escapeHtml(refuel.chofer),
      refuel.odometro != null && `odómetro ${compact(refuel.odometro)}`,
      escapeHtml(refuel.nota),
    ]);
    const when = [state.filter.day ? '' : prettyDate(refuel.fecha), refuel.hora ? clock(refuel.hora) : ''];
    return `<tr>
      <td><b>${compact(refuel.litros)} L</b></td>
      <td>${escapeHtml(refuel.vehiculo)}<br><small>${details}</small></td>
      <td>${joinParts(when, ' ')}</td>
    </tr>`;
  });
  return `<h2>Combustible</h2><table>${rows.join('')}</table>`;
}
