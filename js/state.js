// Everything loaded so far and what is being looked at. Nothing is stored: reloading the page clears it.

export const state = {
  trips: [],
  refuels: [],
  /** Chosen trip; null shows every trip that matches the filter. */
  selected: null,
  /** Trips ticked for the route sheet. */
  marked: new Set(),
  filter: { day: '', vehicle: '' },
};

/** Vehicles and drivers are written by hand. */
export const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

const matches = (day, vehicle) =>
  (!state.filter.day || day === state.filter.day) &&
  (!state.filter.vehicle || sameName(vehicle, state.filter.vehicle));

export const visibleTrips = () => state.trips.filter((t) => matches(t.data.fecha, t.data.vehiculo));
/** Those that can be in a route sheet: the ones that were finished. */
export const finishedTrips = () => visibleTrips().filter((t) => t.data.fin);
export const markedTrips = () => finishedTrips().filter((t) => state.marked.has(t.key));
export const visibleRefuels = () => state.refuels.filter((r) => matches(r.fecha, r.vehiculo));
export const chosenTrips = () => (state.selected ? [state.selected] : visibleTrips());

/** For the same trip the finished copy wins; between equals, the one sent last. */
export function addTrip(trip) {
  const i = state.trips.findIndex((other) => other.key === trip.key);
  if (i < 0) state.trips.push(trip);
  else if (isNewer(trip, state.trips[i])) state.trips[i] = trip;
  state.trips.sort((a, b) => a.data.inicio - b.data.inicio);
}

function isNewer(trip, other) {
  const [a, b] = [Boolean(trip.data.fin), Boolean(other.data.fin)];
  if (a !== b) return a;
  return (trip.sentAt || trip.end) >= (other.sentAt || other.end);
}

export function addRefuel(refuel) {
  state.refuels = [...state.refuels.filter((other) => other.id !== refuel.id), refuel];
}

/** Days with something recorded, latest first. */
export function knownDays() {
  const days = [...state.trips.map((t) => t.data.fecha), ...state.refuels.map((r) => r.fecha)];
  return [...new Set(days)].sort().reverse();
}

export function knownVehicles() {
  const vehicles = [];
  for (const name of [...state.trips.map((t) => t.data.vehiculo), ...state.refuels.map((r) => r.vehiculo)]) {
    if (!vehicles.some((other) => sameName(other, name))) vehicles.push(name);
  }
  return vehicles.sort();
}
