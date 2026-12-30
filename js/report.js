// Contents of a report: what the loaded files say about a period, a vehicle or a driver.

import { noonOf } from './format.js';
import { gapBetween } from './sheet.js';
import { sameName } from './state.js';
import { isDirectTrip } from './trips.js';

const NO_DRIVER = 'Sin nombre';

/**
 * choice: { period: { first, last }, vehicle, driver }, the last two empty for all of them.
 * `trips` and `refuels` are all the loaded ones.
 */
export function buildReport({ period, vehicle, driver }, { trips, refuels }, addresses) {
  const isChosen = (day, itsVehicle, itsDriver) =>
    day >= period.first &&
    day <= period.last &&
    (!vehicle || sameName(itsVehicle, vehicle)) &&
    (!driver || sameName(driverOf(itsDriver), driver));
  const own = trips.filter(({ data }) => isChosen(data.fecha, data.vehiculo, data.chofer));
  const ownRefuels = refuels
    .filter((refuel) => isChosen(refuel.fecha, refuel.vehiculo, refuel.chofer))
    .sort((a, b) => timeOf(a) - timeOf(b));

  const pending = pendingOrders(own, trips);
  const gaps = odometerGaps(own, trips);
  const summarize = (someTrips, someRefuels) => totalsOf(someTrips, someRefuels, pending, gaps);
  const groupBy = (nameOfTrip, nameOfRefuel) =>
    distinctNames([...own.map(nameOfTrip), ...ownRefuels.map(nameOfRefuel)]).map((name) => ({
      name,
      ...summarize(
        own.filter((trip) => sameName(nameOfTrip(trip), name)),
        ownRefuels.filter((refuel) => sameName(nameOfRefuel(refuel), name)),
      ),
    }));

  const vehicles = groupBy((trip) => trip.data.vehiculo, (refuel) => refuel.vehiculo);
  for (const row of vehicles) {
    // with a single driver, the fuel loaded by the others would be missing
    row.kmPerLiter = driver ? null : consumptionOf(ownRefuels.filter((refuel) => sameName(refuel.vehiculo, row.name)));
  }
  return {
    period,
    vehicle,
    driver,
    trips: own,
    refuels: ownRefuels,
    totals: summarize(own, ownRefuels),
    vehicles,
    drivers: groupBy((trip) => driverOf(trip.data.chofer), (refuel) => driverOf(refuel.chofer)),
    days: groupBy((trip) => trip.data.fecha, (refuel) => refuel.fecha),
    unfinished: own.filter((trip) => !trip.data.fin).length,
    issues: issuesOf(own, pending, gaps, addresses),
  };
}

export const driverOf = (name) => name?.trim() || NO_DRIVER;

/** Drivers of the loaded files, for the options of the report. */
export const knownDrivers = ({ trips, refuels }) =>
  distinctNames([...trips.map((trip) => trip.data.chofer), ...refuels.map((refuel) => refuel.chofer)].map(driverOf));

function distinctNames(names) {
  const distinct = [];
  for (const name of names) if (!distinct.some((other) => sameName(other, name))) distinct.push(name);
  return distinct.sort((a, b) => a.localeCompare(b, 'es'));
}

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);
const timeOf = (refuel) => refuel.hora || noonOf(refuel.fecha);

/** Kilometres of the trip by odometer, or null if a reading is missing. */
export const odometerKm = ({ data }) =>
  data.odometro_inicio == null || data.odometro_fin == null ? null : data.odometro_fin - data.odometro_inicio;

function totalsOf(trips, refuels, pending, gaps) {
  const orders = trips.flatMap((trip) => trip.data.paradas).filter((stop) => stop.tipo === 'orden');
  const measured = trips.map(odometerKm).filter((km) => km != null);
  const planned = trips.filter((trip) => trip.plans.length);
  return {
    trips: trips.length,
    minutes: sum(trips.map((trip) => (trip.end - trip.data.inicio) / 60000)),
    km: sum(trips.map((trip) => trip.km)),
    odometerKm: measured.length ? sum(measured) : null,
    /** Trips without both readings, which are missing from odometerKm. */
    unmeasured: trips.length - measured.length,
    plannedKm: planned.length ? sum(planned.flatMap((trip) => trip.plans.map((plan) => plan.km_plan))) : null,
    /** Kilometres of the trips that had a planned route, to compare with plannedKm. */
    kmWithPlan: sum(planned.map((trip) => trip.km)),
    delivered: orders.filter((stop) => stop.estado === 'entregado').length,
    notDelivered: orders.filter((stop) => stop.estado === 'no entregado').length,
    pending: pending.filter(({ trip }) => trips.includes(trip)).length,
    liters: sum(refuels.map((refuel) => refuel.litros)),
    unrecordedKm: sum(gaps.filter(({ trip }) => trips.includes(trip)).map(({ gap }) => Math.max(0, gap.km))),
  };
}

/** Planned orders of finished trips that nobody marked, in that trip or in any other. */
function pendingOrders(own, all) {
  const keyOf = (route, order) => `${route}/${order}`;
  const marked = new Set(all.flatMap((trip) => trip.data.paradas.map((stop) => keyOf(stop.ruta, stop.pedido))));
  const pending = [];
  for (const trip of own.filter(({ data }) => data.fin)) {
    for (const plan of trip.plans) {
      for (const stop of plan.paradas) {
        const key = keyOf(plan.ruta, stop.pedido);
        if (stop.entrega || isDirectTrip(stop.pedido) || marked.has(key)) continue;
        marked.add(key);
        pending.push({ trip, stop });
      }
    }
  }
  return pending;
}

/** Differences between the odometer at the start of a trip and at the end of the previous one of the same vehicle. */
function odometerGaps(own, all) {
  return own.flatMap((trip) => {
    const previous = all.findLast(
      (other) => other.data.inicio < trip.data.inicio && sameName(other.data.vehiculo, trip.data.vehiculo),
    );
    const gap = gapBetween(previous, trip);
    return gap ? [{ trip, gap }] : [];
  });
}

/**
 * Kilometres per litre between the first and the last refuelling with odometer. The first one is left out: it was spent
 * before. Null when there are not two of them. It is exact when the tank was left at the same level both times.
 */
function consumptionOf(refuels) {
  const first = refuels.findIndex((refuel) => refuel.odometro != null);
  const last = refuels.findLastIndex((refuel) => refuel.odometro != null);
  if (first === last) return null;
  const km = refuels[last].odometro - refuels[first].odometro;
  const liters = sum(refuels.slice(first + 1, last + 1).map((refuel) => refuel.litros));
  return km > 0 && liters > 0 ? km / liters : null;
}

/** What somebody should look into, in order. */
function issuesOf(trips, pending, gaps, addresses) {
  const issues = [];
  const add = (trip, time, kind, details) => issues.push({ trip, time, kind, ...details });
  for (const trip of trips) {
    for (const stop of trip.data.paradas) {
      if (stop.tipo === 'orden' && stop.estado === 'no entregado') add(trip, stop.hora, 'failed', { stop });
    }
    for (const stop of trip.stops) {
      if (stop.color === 'red') {
        add(trip, stop.time, 'offRoute', { stop, address: addresses.at(stop.lat, stop.lon) });
      }
    }
  }
  for (const { trip, stop } of pending) {
    const visit = trip.stops.find((other) => other.unconfirmed === stop.pedido);
    add(trip, visit?.time ?? trip.end, 'pending', { stop, visited: Boolean(visit) });
  }
  for (const { trip, gap } of gaps) add(trip, trip.data.inicio, 'gap', { gap });
  return issues.sort((a, b) => a.time - b.time);
}
