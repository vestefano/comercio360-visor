// Geometry on a flat map of Havana. Map coordinates are metres: x grows east and y grows south.

const METERS_PER_LAT = 110750;
const METERS_PER_LON_EQUATOR = 111320;
const ORIGIN = { lat: 23.1, lon: -82.37 };
const METERS_PER_LON = METERS_PER_LON_EQUATOR * Math.cos((ORIGIN.lat * Math.PI) / 180);

export const toX = (lon) => (lon - ORIGIN.lon) * METERS_PER_LON;
export const toY = (lat) => (ORIGIN.lat - lat) * METERS_PER_LAT;

/** Metres between two places. */
export function distance(lat1, lon1, lat2, lon2) {
  const perLon = METERS_PER_LON_EQUATOR * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot((lat1 - lat2) * METERS_PER_LAT, (lon1 - lon2) * perLon);
}

/** Encoded polyline with 5 decimals -> list of [x, y] on the map. */
export function decodePolyline(text) {
  const points = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let byte;
    let shift = 0;
    let value = 0;
    do {
      byte = text.charCodeAt(i++) - 63;
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < text.length) {
    lat += next();
    lon += next();
    points.push([toX(lon / 1e5), toY(lat / 1e5)]);
  }
  return points;
}

/** Metres from a place to the closest of several lines. */
export function distanceToLines(lat, lon, lines) {
  const x = toX(lon);
  const y = toY(lat);
  let best = Infinity;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const dx = line[i][0] - ax;
      const dy = line[i][1] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
  }
  return best;
}

/** [minX, minY, maxX, maxY] of a list of [x, y]. */
export function boundsOf(points) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return b;
}
