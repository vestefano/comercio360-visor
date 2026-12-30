// The map: streets, tracks, planned routes and stops on a canvas, plus dragging and zooming.

import { boundsOf, toX, toY } from './geo.js';
import { BALLS } from './theme.js';

const MIN_SCALE = 0.004; // pixels per metre
const MAX_SCALE = 3;
const HAVANA = [[-9000, -4500], [9000, 9000]];
const FONT = 'system-ui';
const FULL_CIRCLE = 2 * Math.PI;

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

  /** streets: as returned by decodeStreets. */
  setStreets(streets) {
    this.#streets = streets.toSorted((a, b) => b.level - a.level);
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
    const [minX, minY, maxX, maxY] = boundsOf(points.length ? points : HAVANA);
    const inset = this.#scene().bottomInset;
    const freeHeight = Math.max(120, this.#canvas.clientHeight - inset);
    const scale = Math.min(
      (this.#canvas.clientWidth * 0.85) / Math.max(300, maxX - minX),
      (freeHeight * 0.82) / Math.max(300, maxY - minY),
    );
    this.#view = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 + inset / 2 / scale, scale };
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
    const [px, py] = this.#toPixels(x, y);
    if (px < width * 0.08 || px > width * 0.92 || py < height * 0.08 || py > height - inset) {
      this.#view.x = x;
      this.#view.y = y + inset / 2 / this.#view.scale;
      this.#fitted = null;
    }
    this.redraw();
  }

  #toPixels(x, y) {
    const { scale } = this.#view;
    return [
      (x - this.#view.x) * scale + this.#canvas.clientWidth / 2,
      (y - this.#view.y) * scale + this.#canvas.clientHeight / 2,
    ];
  }

  #placeToPixels({ lat, lon }) {
    return this.#toPixels(toX(lon), toY(lat));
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
    ctx.lineCap = ctx.lineJoin = 'round';

    const { trips, position } = this.#scene();
    this.#drawPlans(trips);
    this.#drawTracks(trips, position);
    for (const trip of trips) trip.plans.forEach((plan) => this.#drawPendingStops(plan));
    for (const trip of trips) {
      for (const stop of trip.stops) {
        const ahead =
          position &&
          (trip.data.inicio > position.trip.data.inicio ||
            (trip === position.trip && stop.time > position.time));
        this.#drawBall(stop, ahead ? 0.3 : 1);
      }
    }
    if (position) this.#drawVehicle(position);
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
    ctx.lineCap = ctx.lineJoin = 'round';

    const [left, top] = [x - width / 2 / scale, y - height / 2 / scale];
    const [right, bottom] = [x + width / 2 / scale, y + height / 2 / scale];
    const widths = [Math.max(2, 9 * scale), Math.max(1.3, 7 * scale), Math.max(0.7, 5 * scale), 1.6];
    const named = [];
    for (const street of this.#streets) {
      const { level, bounds } = street;
      if ((level === 2 && scale < 0.05) || (level === 1 && scale < 0.012)) continue;
      if (bounds[0] > right || bounds[2] < left || bounds[1] > bottom || bounds[3] < top) continue;
      ctx.strokeStyle = this.#palette.streets[level];
      ctx.lineWidth = widths[level];
      this.#trace(ctx, street.points);
      ctx.stroke();
      if (street.name && (scale > 0.35 || (level < 2 && scale > 0.12))) named.push(street);
    }
    this.#drawStreetNames(ctx, named, width, height);
    this.#streetsLayer = { key, canvas };
    return canvas;
  }

  #drawStreetNames(ctx, streets, width, height) {
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.#palette.halo;
    ctx.fillStyle = this.#palette.streetName;
    const taken = [];
    for (const { name, points } of streets) {
      const [a, b] = points;
      const middle = points.length > 2 ? points[points.length >> 1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const [x, y] = this.#toPixels(...middle);
      const size = ctx.measureText(name).width;
      const overlaps = taken.some((t) => Math.abs(t.x - x) < (t.size + size) / 2 + 8 && Math.abs(t.y - y) < 18);
      if (x < 0 || y < 0 || x > width || y > height || overlaps) continue;
      taken.push({ x, y, size });
      ctx.strokeText(name, x, y);
      ctx.fillText(name, x, y);
    }
  }

  /** Path of a line, or only of its first `count` points. */
  #trace(ctx, points, count = points.length) {
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const [x, y] = this.#toPixels(...points[i]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  }

  #drawPlans(trips) {
    const ctx = this.#ctx;
    ctx.setLineDash([9, 8]);
    ctx.strokeStyle = this.#palette.plan;
    ctx.lineWidth = 3.5;
    for (const line of trips.flatMap((trip) => trip.plans.flatMap((plan) => plan.lines))) {
      this.#trace(ctx, line);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** During the replay the whole track is faint and the part already covered is solid. */
  #drawTracks(trips, position) {
    const ctx = this.#ctx;
    ctx.strokeStyle = this.#palette.track;
    ctx.lineWidth = 4;
    const current = position ? trips.indexOf(position.trip) : trips.length;
    trips.forEach((trip, i) => {
      if (i >= current) {
        ctx.globalAlpha = 0.28;
        this.#trace(ctx, trip.line);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (i < current) {
        this.#trace(ctx, trip.line);
        ctx.stroke();
      } else if (i === current) {
        this.#trace(ctx, trip.line, position.index + 1);
        ctx.lineTo(...this.#toPixels(position.x, position.y));
        ctx.stroke();
      }
    });
  }

  /** Warehouse and planned stops the driver has not marked. */
  #drawPendingStops(plan) {
    const ctx = this.#ctx;
    const palette = this.#palette;
    ctx.textAlign = 'center';
    const [wx, wy] = this.#placeToPixels(plan.almacen);
    ctx.fillStyle = palette.warehouse;
    ctx.beginPath();
    ctx.roundRect(wx - 11, wy - 11, 22, 22, 5);
    ctx.fill();
    ctx.fillStyle = palette.border;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('A', wx, wy + 4.5);

    ctx.font = `bold 11px ${FONT}`;
    ctx.lineWidth = 2;
    for (const stop of plan.paradas.filter((s) => !s.entrega)) {
      const [x, y] = this.#placeToPixels(stop);
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, FULL_CIRCLE);
      ctx.fillStyle = palette.pendingFill;
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle = palette.pending;
      ctx.stroke();
      ctx.fillText(stop.n, x, y + 4);
    }
  }

  #drawBall(stop, opacity) {
    const ctx = this.#ctx;
    const [x, y] = this.#placeToPixels(stop);
    const radius = stop === this.#openStop ? 15 : 12;
    const [light, body, shade, text] = BALLS[stop.color];
    const fill = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.42, radius * 0.08, x, y, radius);
    fill.addColorStop(0, light);
    fill.addColorStop(0.52, body);
    fill.addColorStop(1, shade);
    ctx.globalAlpha = opacity;
    this.#disc(x, y + 1.5, radius + 1, '#0004');
    this.#disc(x, y, radius, fill);
    ctx.font = `bold ${radius}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = text;
    ctx.fillText(stop.label, x, y + radius * 0.36);
    ctx.globalAlpha = 1;
  }

  #drawVehicle(position) {
    const [x, y] = this.#toPixels(position.x, position.y);
    this.#disc(x, y, 17, '#e8710a44');
    this.#disc(x, y, 9, '#fff');
    this.#disc(x, y, 6.5, '#e8710a');
  }

  #disc(x, y, radius, fill) {
    this.#ctx.beginPath();
    this.#ctx.arc(x, y, radius, 0, FULL_CIRCLE);
    this.#ctx.fillStyle = fill;
    this.#ctx.fill();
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
