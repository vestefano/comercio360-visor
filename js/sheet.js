// Contents of the route sheet of each vehicle. The app builds the same one in RouteSheet.kt.

import { dayOf, noonOf } from './format.js';
import { sameVehicle } from './state.js';

const DELIVERED = 'entregado';
const NOT_DELIVERED = 'no entregado';

/**
 * One sheet per vehicle with the chosen trips. `known` has every loaded trip, to give each refuelling to only one of them.
 * Trips that were still being recorded cannot be in a sheet.
 */
export function buildSheets(chosen, known, refuels, addresses) {
  const vehicles = [];
  for (const { data } of chosen) {
    if (!vehicles.some((name) => sameVehicle(name, data.vehiculo))) vehicles.push(data.vehiculo);
  }
  return vehicles.map((vehicle) => {
    const own = (trip) => sameVehicle(trip.data.vehiculo, vehicle);
    const trips = chosen.filter(own).sort((a, b) => a.data.inicio - b.data.inicio);
    const allTrips = known.filter(own);
    const ownRefuels = refuels.filter(
      (refuel) => sameVehicle(refuel.vehiculo, vehicle) && trips.includes(tripOf(refuel, allTrips)),
    );
    return buildSheet(vehicle, trips, ownRefuels, addresses);
  });
}

function buildSheet(vehicle, trips, refuels, addresses) {
  const inside = (trip) => refuels.filter((refuel) => refuel.hora && isDuring(refuel.hora, trip));
  const outside = refuels.filter((refuel) => !trips.some((trip) => inside(trip).includes(refuel)));

  const rows = [];
  let previous = null;
  for (const trip of trips) {
    const gap = gapBetween(previous, trip);
    rows.push({ time: trip.data.inicio, gap, trip: tripRow(trip, inside(trip), addresses) });
    previous = trip;
  }
  rows.push(...outside.map((refuel) => ({ time: timeOf(refuel), refuel: refuelRow(refuel) })));
  rows.sort((a, b) => a.time - b.time);

  const tripRows = rows.filter((row) => row.trip).map((row) => row.trip);
  const orders = trips.flatMap((trip) => trip.data.paradas).filter((stop) => stop.tipo === 'orden');
  const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);
  return {
    vehicle,
    drivers: distinct(trips.map((trip) => trip.data.chofer)),
    licenses: distinct(trips.map((trip) => trip.data.licencia)),
    firstDay: trips[0].data.fecha,
    lastDay: dayOf(trips.at(-1).end),
    odometerStart: trips.map((trip) => trip.data.odometro_inicio).find((n) => n != null) ?? null,
    odometerEnd: trips.map((trip) => trip.data.odometro_fin).findLast((n) => n != null) ?? null,
    rows,
    trips: trips.length,
    minutes: sum(tripRows.map((row) => row.minutes)),
    km: sum(tripRows.map((row) => row.km)),
    usesGps: tripRows.some((row) => row.isGps),
    delivered: orders.filter((stop) => stop.estado === DELIVERED).length,
    notDelivered: orders.filter((stop) => stop.estado === NOT_DELIVERED).length,
    liters: sum(refuels.map((refuel) => refuel.litros)),
    outsideKm: sum(rows.map((row) => Math.max(0, row.gap?.km ?? 0))),
  };
}

function tripRow(trip, refuels, addresses) {
  const { data, points, end } = trip;
  const { odometro_inicio: from, odometro_fin: to } = data;
  const isGps = from == null || to == null;
  const addressOf = (point) => (point ? addresses.at(point[1], point[2]) : '');
  const stops = [
    ...data.paradas.map((stop) => stopRow(stop, points, addresses)),
    ...refuels.map(refuelRow),
  ].sort((a, b) => a.time - b.time);
  return {
    day: data.fecha,
    driver: data.chofer,
    origin: addressOf(points[0]),
    destination: addressOf(points.at(-1)),
    start: data.inicio,
    end,
    // the difference between the times as they are printed, without seconds
    minutes: minuteOf(end) - minuteOf(data.inicio),
    odometerStart: from,
    odometerEnd: to,
    km: isGps ? trip.km : to - from,
    isGps,
    stops,
  };
}

function stopRow(stop, points, addresses) {
  const isOrder = stop.tipo === 'orden';
  const place = stop.lat != null ? [stop.hora, stop.lat, stop.lon] : closestInTime(points, stop.hora);
  return {
    time: stop.hora,
    kind: isOrder ? 'order' : 'other',
    platform: stop.plataforma,
    order: stop.orden,
    municipality: place ? addresses.municipality(place[1], place[2]) : '',
    status: stop.estado,
    note: stop.nota,
  };
}

const refuelRow = (refuel) => ({
  time: timeOf(refuel),
  kind: 'refuel',
  day: refuel.fecha,
  hasTime: Boolean(refuel.hora),
  liters: refuel.litros,
  odometer: refuel.odometro,
  note: refuel.nota,
});

/** What the odometer moved between two trips of the sheet, if it did not match. */
function gapBetween(previous, trip) {
  const from = previous?.data.odometro_fin;
  const to = trip.data.odometro_inicio;
  return from == null || to == null || from === to ? null : { from, to, km: to - from };
}

const minuteOf = (time) => Math.floor(time / 60000);

const isDuring = (time, trip) => time >= trip.data.inicio && time <= trip.end;

/** Refuellings noted on another day have no time: they count as done at noon. */
const timeOf = (refuel) => refuel.hora || noonOf(refuel.fecha);

/** The trip in which the vehicle was refuelled or, if it was not recording, the closest one. */
function tripOf(refuel, trips) {
  const time = timeOf(refuel);
  const away = (trip) => Math.max(0, trip.data.inicio - time, time - trip.end);
  return trips.reduce((best, trip) => (!best || away(trip) < away(best) ? trip : best), null);
}

const closestInTime = (points, time) =>
  points.reduce((best, point) => (!best || Math.abs(point[0] - time) < Math.abs(best[0] - time) ? point : best), null);

const distinct = (names) => [...new Set(names.filter(Boolean))];
