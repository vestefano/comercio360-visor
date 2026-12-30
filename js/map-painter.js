// Draws the map on a canvas: the one on the screen and the one of the reports.

import { boundsOf, toX, toY } from './geo.js';
import { BALLS } from './theme.js';

const HAVANA = [[-9000, -4500], [9000, 9000]];
const FONT = 'system-ui';
const FULL_CIRCLE = 2 * Math.PI;

/** Minor streets first, so that the main ones stay on top. */
export const inDrawingOrder = (streets) => streets.toSorted((a, b) => b.level - a.level);

/** View that shows all these points above `inset` pixels at the bottom. Without points, the whole city. */
export function fitView(points, width, height, inset = 0) {
  const [minX, minY, maxX, maxY] = boundsOf(points.length ? points : HAVANA);
  const freeHeight = Math.max(120, height - inset);
  const scale = Math.min(
    (width * 0.85) / Math.max(300, maxX - minX),
    (freeHeight * 0.82) / Math.max(300, maxY - minY),
  );
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 + inset / 2 / scale, scale };
}

/** [x, y] on the map -> pixels of a frame { width, height, view }. view: { x, y, scale }, its centre and pixels per metre. */
export const toPixels = ({ width, height, view }, x, y) => [
  (x - view.x) * view.scale + width / 2,
  (y - view.y) * view.scale + height / 2,
];

/** Draws one frame: { width, height, view }. */
export class MapPainter {
  #ctx;
  #frame;
  #palette;

  constructor(ctx, frame, palette) {
    this.#ctx = ctx;
    this.#frame = frame;
    this.#palette = palette;
    ctx.lineCap = ctx.lineJoin = 'round';
  }

  #placeToPixels({ lat, lon }) {
    return toPixels(this.#frame, toX(lon), toY(lat));
  }

  /** streets: as returned by inDrawingOrder. */
  streets(streets) {
    const ctx = this.#ctx;
    const { width, height, view } = this.#frame;
    const { x, y, scale } = view;
    const [left, top] = [x - width / 2 / scale, y - height / 2 / scale];
    const [right, bottom] = [x + width / 2 / scale, y + height / 2 / scale];
    const widths = [Math.max(2, 9 * scale), Math.max(1.3, 7 * scale), Math.max(0.7, 5 * scale), 1.6];
    const named = [];
    for (const street of streets) {
      const { level, bounds } = street;
      if ((level === 2 && scale < 0.05) || (level === 1 && scale < 0.012)) continue;
      if (bounds[0] > right || bounds[2] < left || bounds[1] > bottom || bounds[3] < top) continue;
      ctx.strokeStyle = this.#palette.streets[level];
      ctx.lineWidth = widths[level];
      this.#trace(street.points);
      ctx.stroke();
      if (street.name && (scale > 0.35 || (level < 2 && scale > 0.12))) named.push(street);
    }
    this.#streetNames(named);
  }

  #streetNames(streets) {
    const ctx = this.#ctx;
    const { width, height } = this.#frame;
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.#palette.halo;
    ctx.fillStyle = this.#palette.streetName;
    const taken = [];
    for (const { name, points } of streets) {
      const [a, b] = points;
      const middle = points.length > 2 ? points[points.length >> 1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const [x, y] = toPixels(this.#frame, ...middle);
      const size = ctx.measureText(name).width;
      const overlaps = taken.some((t) => Math.abs(t.x - x) < (t.size + size) / 2 + 8 && Math.abs(t.y - y) < 18);
      if (x < 0 || y < 0 || x > width || y > height || overlaps) continue;
      taken.push({ x, y, size });
      ctx.strokeText(name, x, y);
      ctx.fillText(name, x, y);
    }
  }

  /** Path of a line, or only of its first `count` points. */
  #trace(points, count = points.length) {
    const ctx = this.#ctx;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const [x, y] = toPixels(this.#frame, ...points[i]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  }

  plan(plan) {
    const ctx = this.#ctx;
    ctx.setLineDash([9, 8]);
    ctx.strokeStyle = this.#palette.plan;
    ctx.lineWidth = 3.5;
    for (const line of plan.lines) {
      this.#trace(line);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  track(line, { width = 4, opacity = 1 } = {}) {
    const ctx = this.#ctx;
    ctx.strokeStyle = this.#palette.track;
    ctx.lineWidth = width;
    ctx.globalAlpha = opacity;
    this.#trace(line);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** The part of a track already covered at a moment of the replay. */
  trackUntil(line, { index, x, y }) {
    const ctx = this.#ctx;
    ctx.strokeStyle = this.#palette.track;
    ctx.lineWidth = 4;
    this.#trace(line, index + 1);
    ctx.lineTo(...toPixels(this.#frame, x, y));
    ctx.stroke();
  }

  /** Warehouse and planned stops the driver has not marked. */
  pendingStops(plan) {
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

  ball(stop, { radius = 12, opacity = 1 } = {}) {
    const ctx = this.#ctx;
    const [x, y] = this.#placeToPixels(stop);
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

  /** Small mark, for maps with many stops. */
  dot(mapX, mapY, color) {
    const [x, y] = toPixels(this.#frame, mapX, mapY);
    this.#disc(x, y, 6, '#fff');
    this.#disc(x, y, 4.5, color);
  }

  vehicle(position) {
    const [x, y] = toPixels(this.#frame, position.x, position.y);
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
}
