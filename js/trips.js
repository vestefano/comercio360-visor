// Reads the files exported by the app and works out what the viewer shows.
// The Spanish names (viajes, paradas, puntos…) are the fields of the file format: see FORMATO.md.

import { dayOf, joinParts } from './format.js';
import { decodePolyline, distance, distanceToLines, toX, toY } from './geo.js';

const MINUTE = 60000;
const MAX_ACCURACY = 50; // metres
const MAX_SPEED = 35; // metres per second
const PAUSE_RADIUS = 60; // metres
const PAUSE_MINUTES = 5;
const OFF_ROUTE = 150; // metres
const NEAR_WAREHOUSE = 200; // metres

export class UnsupportedVersionError extends Error {}

/** Content of a file -> { day, trips, refuels }. Throws if it is not an export of the app. */
export function readExport(text) {
  const data = JSON.parse(text);
  if (data.formato === 'superzon53-jornada') {
    if (data.version !== 1) throw new UnsupportedVersionError();
    const trips = data.viajes.map((trip) => prepareTrip(trip, data.enviado));
    return { day: data.fecha, trips, refuels: data.combustible };
  }
  if (data.formato === 'superzon53-recorrido') {
    return { day: '', trips: [prepareTrip(fromVersion1App(data), data.enviado)], refuels: [] };
  }
  throw new TypeError('Not an export of the app');
}

/** Files from app 1.x carried a single route; they are converted to the current shape. */
function fromVersion1App(old) {
  const stops = old.paradas
    .filter((stop) => stop.entrega)
    .map((stop) => ({
      ...stop.entrega,
      id: stop.pedido,
      tipo: isDirectTrip(stop.pedido) ? 'libre' : 'orden',
      plataforma: '',
      orden: stop.pedido,
    }));
  const plan = {
    ruta: old.ruta,
    vehiculo: old.vehiculo,
    km_plan: old.km_plan,
    almacen: old.almacen,
    tramos: old.tramos,
    paradas: old.paradas,
    inicio: old.inicio,
    fin: old.fin,
  };
  return {
    inicio: old.inicio,
    fin: old.fin,
    fecha: dayOf(old.inicio),
    chofer: old.chofer,
    vehiculo: old.vehiculo,
    motivo: '',
    odometro_inicio: null,
    odometro_fin: null,
    puntos: old.puntos,
    paradas: stops,
    planes: [plan],
  };
}

export const isDirectTrip = (orderId) => orderId.startsWith('viaje-');

/**
 * Trip as the rest of the viewer uses it. `data` is the trip as it came in the file.
 * points: [time, lat, lon, accuracy, metres so far]; line: the same places as [x, y] on the map.
 */
function prepareTrip(data, sentAt) {
  const points = cleanTrack(data.puntos);
  const lastTime = data.puntos.at(-1)?.[0] || data.inicio;
  const end = data.fin || Math.max(lastTime, sentAt || 0);
  const plans = data.planes.map((plan) => ({
    ...plan,
    lines: plan.tramos.map((leg) => decodePolyline(leg.trazo)),
  }));
  return {
    key: data.inicio,
    data,
    sentAt,
    points,
    end,
    plans,
    km: points.length ? points.at(-1)[4] / 1000 : 0,
    line: points.map(([, lat, lon]) => [toX(lon), toY(lat)]),
    longestGap: longestGap(data.puntos),
    stops: findStops(data, points, plans, end),
  };
}

/** Drops inaccurate points, GPS jitter while parked and impossible jumps. Same rules as in the app. */
function cleanTrack(raw) {
  const clean = [];
  let last = null;
  let meters = 0;
  for (const point of raw) {
    const [time, lat, lon, accuracy] = point;
    if (accuracy > MAX_ACCURACY) continue;
    if (last) {
      const moved = distance(last[1], last[2], lat, lon);
      const jitter = Math.max(15, Math.max(last[3], accuracy) * 0.8);
      const seconds = Math.max(1, (time - last[0]) / 1000);
      if (moved < jitter || moved / seconds > MAX_SPEED) continue;
      meters += moved;
    }
    last = point;
    clean.push([time, lat, lon, accuracy, meters]);
  }
  return clean;
}

/** Longest time without GPS while the vehicle was moving, in minutes. */
function longestGap(raw) {
  let gap = 0;
  for (let i = 1; i < raw.length; i++) {
    const [a, b] = [raw[i - 1], raw[i]];
    if (distance(a[1], a[2], b[1], b[2]) > 200) gap = Math.max(gap, (b[0] - a[0]) / MINUTE);
  }
  return gap;
}

/** Places where the vehicle stayed a while. A long stretch without signal is not a pause. */
function findPauses(points, end) {
  const pauses = [];
  let i = 0;
  while (i < points.length) {
    const [start, lat, lon] = points[i];
    let j = i;
    while (j + 1 < points.length && distance(lat, lon, points[j + 1][1], points[j + 1][2]) < PAUSE_RADIUS) j++;
    const last = points[j];
    const next = points[j + 1];
    let until = last[0];
    if (!next) until = Math.max(end || 0, last[0]);
    else if (distance(last[1], last[2], next[1], next[2]) < 300) until = next[0];
    const minutes = (until - start) / MINUTE;
    if (minutes >= PAUSE_MINUTES) pauses.push({ start, until, minutes, lat, lon, marked: false });
    i = j + 1;
  }
  return pauses;
}

/**
 * Stops marked by the driver plus the pauses they did not mark, in order.
 * green: order; yellow: free stop; red: off the route that was being done.
 */
function findStops(data, points, plans, end) {
  const pauses = findPauses(points, end);
  // "off route" only makes sense while a delivery route was being done
  const plansAt = (time) =>
    plans.filter((plan) => time >= plan.inicio - MINUTE && time <= (plan.fin || Infinity));
  const nearPlan = (plan, lat, lon) =>
    distanceToLines(lat, lon, plan.lines) <= OFF_ROUTE ||
    atWarehouse(plan, lat, lon) ||
    plan.paradas.some((stop) => distance(lat, lon, stop.lat, stop.lon) < OFF_ROUTE);
  const freeColor = (lat, lon, time) => {
    const active = plansAt(time);
    return active.length && !active.some((plan) => nearPlan(plan, lat, lon)) ? 'red' : 'yellow';
  };

  const stops = [];
  for (const marked of data.paradas) {
    const place = marked.lat != null ? marked : closestInTime(points, marked.hora);
    if (!place) continue;
    const { lat, lon } = place;
    const pause = pauses.find(
      (p) =>
        marked.hora >= p.start - 2 * MINUTE &&
        marked.hora <= p.until + 2 * MINUTE &&
        distance(p.lat, p.lon, lat, lon) < 200,
    );
    if (pause) pause.marked = true;
    const isOrder = marked.tipo === 'orden';
    const platform = marked.plataforma ? `${marked.plataforma} · ` : '';
    stops.push({
      time: marked.hora,
      lat,
      lon,
      minutes: pause?.minutes,
      color: isOrder ? 'green' : freeColor(lat, lon, marked.hora),
      failed: marked.estado === 'no entregado',
      title: isOrder ? `${platform}orden ${marked.orden}` : marked.nota || 'Parada marcada',
      // direct trips also have a result, although they are not orders
      text: joinParts([marked.estado, isOrder && marked.nota], ': '),
    });
  }

  for (const pause of pauses) {
    if (pause.marked) continue;
    const { lat, lon, start, minutes } = pause;
    const active = plansAt(start);
    const planned = active
      .flatMap((plan) => plan.paradas)
      .find((stop) => distance(lat, lon, stop.lat, stop.lon) < OFF_ROUTE);
    const isOrder = Boolean(planned) && !isDirectTrip(planned.pedido);
    let title = 'Parada sin marcar';
    if (active.some((plan) => atWarehouse(plan, lat, lon))) title = 'En el almacén';
    else if (isOrder) title = `Junto a la orden ${planned.pedido}`;
    stops.push({
      time: start,
      lat,
      lon,
      minutes,
      color: isOrder ? 'green' : freeColor(lat, lon, start),
      /** Order beside the vehicle, that the driver did not mark. */
      unconfirmed: isOrder && planned.pedido,
      title,
      text: isOrder ? 'el chofer no la marcó' : '',
    });
  }

  stops.sort((a, b) => a.time - b.time);
  stops.forEach((stop, i) => {
    stop.number = i + 1;
    stop.label = stop.unconfirmed ? '?' : stop.failed ? '✕' : String(stop.number);
  });
  return stops;
}

const atWarehouse = (plan, lat, lon) =>
  distance(lat, lon, plan.almacen.lat, plan.almacen.lon) < NEAR_WAREHOUSE;

/** Where the vehicle was at a given time, for stops marked without GPS signal. */
function closestInTime(points, time) {
  if (!points.length) return null;
  const [, lat, lon] = points.reduce((a, b) => (Math.abs(b[0] - time) < Math.abs(a[0] - time) ? b : a));
  return { lat, lon };
}
