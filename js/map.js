// The map on the screen: what is chosen, the replay, and dragging and zooming.

import { toX, toY } from './geo.js';
import { fitView, MapPainter, toPixels } from './map-painter.js';

const MIN_SCALE = 0.004; // pixels per metre
const MAX_SCALE = 3;

export class MapView {
  #canvas;
  #ctx;
  #popup;
  #scene;
  #view = { x: 0, y: 0, scale: 0.03 };
  #palette = null;
  #streets = [];
  #streetsLayer = null;
  #openStop = null;
  #frameRequested = false;
  /** Points of the last fit; null once the user moves the map. */
  #fitted = null;

  /**
   * scene() returns what to draw: { trips, position, bottomInset }.
   * position is the moment being replayed, or null; popupHtml(stop) is the text of a stop.
   */
  constructor({ canvas, popup, scene, popupHtml }) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#popup = popup;
    this.#scene = scene;
    this.popupHtml = popupHtml;
    this.#listen();
    new ResizeObserver(() => (this.#fitted ? this.fit(this.#fitted) : this.redraw())).observe(canvas);
  }

  /** streets: as returned by inDrawingOrder. */
  setStreets(streets) {
    this.#streets = streets;
    this.#streetsLayer = null;
    this.redraw();
  }

  setPalette(palette) {
    this.#palette = palette;
    this.#streetsLayer = null;
    this.redraw();
  }

  redraw() {
    if (this.#frameRequested) return;
    this.#frameRequested = true;
    requestAnimationFrame(() => {
      this.#frameRequested = false;
      this.#draw();
    });
  }

  /** Shows all these points, clear of the replay bar. Without points, the whole city. */
  fit(points) {
    this.#fitted = points;
    const { clientWidth, clientHeight } = this.#canvas;
    this.#view = fitView(points, clientWidth, clientHeight, this.#scene().bottomInset);
    this.redraw();
  }

  zoomBy(factor, x = this.#canvas.clientWidth / 2, y = this.#canvas.clientHeight / 2) {
    const view = this.#view;
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
    const dx = x - this.#canvas.clientWidth / 2;
    const dy = y - this.#canvas.clientHeight / 2;
    view.x += dx / view.scale - dx / scale;
    view.y += dy / view.scale - dy / scale;
    view.scale = scale;
    this.#fitted = null;
    this.redraw();
  }

  /** Centres a stop and opens its popup. */
  goToStop(stop) {
    this.#view = { x: toX(stop.lon), y: toY(stop.lat), scale: Math.max(this.#view.scale, 0.25) };
    this.#fitted = null;
    this.openStop(stop);
  }

  openStop(stop) {
    this.#openStop = stop;
    if (stop) this.#popup.innerHTML = this.popupHtml(stop);
    this.redraw();
  }

  /** Moves the map only when the vehicle gets close to the edge. */
  keepInView({ x, y }) {
    const width = this.#canvas.clientWidth;
    const height = this.#canvas.clientHeight;
    const inset = this.#scene().bottomInset + 20;
    const [px, py] = toPixels(this.#frame, x, y);
    if (px < width * 0.08 || px > width * 0.92 || py < height * 0.08 || py > height - inset) {
      this.#view.x = x;
      this.#view.y = y + inset / 2 / this.#view.scale;
      this.#fitted = null;
    }
    this.redraw();
  }

  get #frame() {
    return { width: this.#canvas.clientWidth, height: this.#canvas.clientHeight, view: this.#view };
  }

  #placeToPixels({ lat, lon }) {
    return toPixels(this.#frame, toX(lon), toY(lat));
  }

  // ---------------------------------------------------------------- drawing

  #draw() {
    const canvas = this.#canvas;
    const ctx = this.#ctx;
    const ratio = devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !this.#palette) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.#drawStreets(width, height, ratio), 0, 0);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const painter = new MapPainter(ctx, this.#frame, this.#palette);
    const { trips, position } = this.#scene();
    const plans = trips.flatMap((trip) => trip.plans);
    plans.forEach((plan) => painter.plan(plan));
    this.#drawTracks(painter, trips, position);
    plans.forEach((plan) => painter.pendingStops(plan));
    for (const trip of trips) {
      for (const stop of trip.stops) {
        const ahead =
          position &&
          (trip.data.inicio > position.trip.data.inicio ||
            (trip === position.trip && stop.time > position.time));
        painter.ball(stop, { radius: stop === this.#openStop ? 15 : 12, opacity: ahead ? 0.3 : 1 });
      }
    }
    if (position) painter.vehicle(position);
    this.#placePopup(trips);
  }

  /** Streets are drawn aside and reused while the map does not move, which keeps the replay smooth. */
  #drawStreets(width, height, ratio) {
    const { x, y, scale } = this.#view;
    const key = [x, y, scale, width, height, ratio].join();
    if (this.#streetsLayer?.key === key) return this.#streetsLayer.canvas;
    const canvas = this.#streetsLayer?.canvas ?? document.createElement('canvas');
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    new MapPainter(ctx, this.#frame, this.#palette).streets(this.#streets);
    this.#streetsLayer = { key, canvas };
    return canvas;
  }

  /** During the replay the whole track is faint and the part already covered is solid. */
  #drawTracks(painter, trips, position) {
    const current = position ? trips.indexOf(position.trip) : trips.length;
    trips.forEach((trip, i) => {
      if (i < current) painter.track(trip.line);
      else painter.track(trip.line, { opacity: 0.28 });
      if (i === current) painter.trackUntil(trip.line, position);
    });
  }

  #placePopup(trips) {
    const stop = this.#openStop;
    this.#popup.hidden = !stop || !trips.some((trip) => trip.stops.includes(stop));
    if (this.#popup.hidden) return;
    const [x, y] = this.#placeToPixels(stop);
    this.#popup.style.left = `${x}px`;
    this.#popup.style.top = `${y}px`;
  }

  // ---------------------------------------------------------------- mouse and fingers

  #listen() {
    const canvas = this.#canvas;
    const pointers = new Map();
    let moved = 0;

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pointers.size === 1) moved = 0;
    });

    canvas.addEventListener('pointermove', (e) => {
      const from = pointers.get(e.pointerId);
      if (!from) return;
      const to = [e.offsetX, e.offsetY];
      moved += Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (pointers.size === 2) {
        const [, other] = [...pointers].find(([id]) => id !== e.pointerId);
        const spread = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
        this.zoomBy(spread(to) / spread(from), (to[0] + other[0]) / 2, (to[1] + other[1]) / 2);
      } else {
        this.#view.x -= (to[0] - from[0]) / this.#view.scale;
        this.#view.y -= (to[1] - from[1]) / this.#view.scale;
        this.#fitted = null;
        this.redraw();
      }
      pointers.set(e.pointerId, to);
    });

    canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
    canvas.addEventListener('pointerup', (e) => {
      pointers.delete(e.pointerId);
      if (moved <= 6) this.openStop(this.#stopAt(e.offsetX, e.offsetY));
    });
  }

  #stopAt(x, y) {
    let closest = null;
    let best = 20;
    for (const stop of this.#scene().trips.flatMap((trip) => trip.stops)) {
      const [sx, sy] = this.#placeToPixels(stop);
      const d = Math.hypot(sx - x, sy - y);
      if (d < best) [best, closest] = [d, stop];
    }
    return closest;
  }
}
