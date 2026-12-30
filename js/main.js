// Entry point: connects the page with the map, the replay and the loaded trips.

import { setUpDownload } from './download.js';
import { prettyDate } from './format.js';
import { toX, toY } from './geo.js';
import { MapView } from './map.js';
import { detailsHtml, optionsHtml, popupHtml, tripListHtml } from './panel.js';
import { Replay } from './replay.js';
import { addRefuel, addTrip, chosenTrips, knownDays, knownVehicles, state, visibleTrips } from './state.js';
import { setUpTheme } from './theme.js';
import { readExport, UnsupportedVersionError } from './trips.js';

const byId = (id) => document.getElementById(id);
const player = byId('player');

const map = new MapView({
  canvas: byId('map'),
  popup: byId('popup'),
  popupHtml,
  scene: () => ({
    trips: chosenTrips(),
    position: replay.current,
    bottomInset: player.hidden ? 0 : player.offsetHeight + 10,
  }),
});

const replay = new Replay({
  ui: {
    player,
    play: byId('play'),
    stop: byId('stop'),
    slower: byId('slower'),
    faster: byId('faster'),
    speed: byId('speed'),
    clock: byId('clock'),
    shorten: byId('shorten'),
    timeline: byId('timeline'),
    marks: byId('marks'),
  },
  onMove: (position) => map.keepInView(position),
  onPlay: () => map.openStop(null),
  onStop: fitAll,
});

function fitAll() {
  map.fit(
    chosenTrips().flatMap((trip) => [
      ...trip.line,
      ...trip.stops.map((stop) => [toX(stop.lon), toY(stop.lat)]),
      ...trip.plans.flatMap((plan) => plan.lines.flat()),
    ]),
  );
}

/** Shows what is chosen after loading files, filtering or picking a trip. */
function refresh() {
  if (state.selected && !visibleTrips().includes(state.selected)) state.selected = null;
  byId('trips').innerHTML = tripListHtml();
  if (state.trips.length || state.refuels.length) byId('info').innerHTML = detailsHtml();
  replay.load(chosenTrips());
  fitAll();
}

async function loadFiles(files) {
  const errors = [];
  let lastDay = '';
  let read = 0;
  for (const file of files) {
    try {
      const { day, trips, refuels } = readExport(await file.text());
      refuels.forEach(addRefuel);
      trips.forEach(addTrip);
      read += trips.length;
      lastDay = trips.at(-1)?.data.fecha || day || lastDay;
    } catch (error) {
      errors.push(
        error instanceof UnsupportedVersionError
          ? `${file.name} es de una versión más nueva de la app. Actualiza el visor.`
          : `${file.name} no es un recorrido. Pide al chofer el archivo que sale con "Enviar".`,
      );
    }
  }
  byId('error').textContent = errors.join(' ');
  updateFilters(lastDay);
  const visible = visibleTrips();
  state.selected = read === 1 && visible.length === 1 ? visible[0] : null;
  refresh();
}

/** Refills both filters and moves to `day` if something was loaded. */
function updateFilters(day) {
  const days = knownDays();
  const vehicles = knownVehicles();
  if (day) state.filter.day = day;
  if (!vehicles.includes(state.filter.vehicle)) state.filter.vehicle = '';
  byId('date').innerHTML = optionsHtml('Todas', days.map((d) => [d, prettyDate(d)]));
  byId('vehicle').innerHTML = optionsHtml('Todos', vehicles.map((v) => [v, v]));
  byId('date').value = state.filter.day;
  byId('vehicle').value = state.filter.vehicle;
  byId('filters').hidden = !days.length;
}

const tripByKey = (key) => state.trips.find((trip) => String(trip.key) === key) ?? null;

byId('files').addEventListener('change', (e) => {
  loadFiles([...e.target.files]);
  e.target.value = '';
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  loadFiles([...e.dataTransfer.files]);
});

for (const [id, field] of [['date', 'day'], ['vehicle', 'vehicle']]) {
  byId(id).addEventListener('change', (e) => {
    state.filter[field] = e.target.value;
    state.selected = null;
    refresh();
  });
}

byId('trips').addEventListener('click', (e) => {
  const button = e.target.closest('.trip');
  if (!button) return;
  const trip = tripByKey(button.dataset.trip);
  state.selected = trip === state.selected ? null : trip;
  map.openStop(null);
  refresh();
});

byId('info').addEventListener('click', (e) => {
  const row = e.target.closest('tr[data-stop]');
  if (row) map.goToStop(tripByKey(row.dataset.trip).stops[row.dataset.stop - 1]);
});

byId('zoom-in').addEventListener('click', () => map.zoomBy(1.6));
byId('zoom-out').addEventListener('click', () => map.zoomBy(1 / 1.6));
byId('fit-all').addEventListener('click', fitAll);

document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || !replay.available || /BUTTON|SELECT|INPUT/.test(e.target.tagName)) return;
  e.preventDefault();
  replay.toggle();
});

setUpTheme(byId('theme'), (palette) => map.setPalette(palette));
setUpDownload(byId('app-download'), byId('app-version'));
fitAll();

fetch('data/streets.json')
  .then((response) => (response.ok ? response.json() : Promise.reject(new Error(response.statusText))))
  .then((streets) => map.setStreets(streets))
  .catch(() => {
    byId('error').textContent = 'No se pudieron cargar las calles del mapa. Recarga la página.';
  });
