/*
 * A straight route for a scientist travelling to the patient, with a smooth
 * stop: constant speed, then a gentle slow-down over the last few metres so
 * they ease to a halt exactly on the destination (no sudden stop).
 *
 * Positions are a pure function of TIME, so they can be drawn at 60 fps
 * without any React updates (see RiderMarker.jsx).
 *
 * TODO(backend): when real tracking exists, the backend can either send a
 * route like this (start, stop, startedAt, speed) or live positions
 * ({ lat, lng } every second or two) — RiderMarker supports both.
 */

const METRES_PER_DEGREE = 111320;

export function makeRoute({ start, stop, startedAt, speedMps, decelM = 16 }) {
  const dNorth = (stop.lat - start.lat) * METRES_PER_DEGREE;
  const dEast =
    (stop.lng - start.lng) *
    METRES_PER_DEGREE *
    Math.cos((start.lat * Math.PI) / 180);

  return {
    start,
    stop,
    startedAt,
    speedMps,
    decelM,
    total: Math.hypot(dNorth, dEast),
    // compass bearing, degrees (0 = north): the way the bike faces
    bearing: (Math.atan2(dEast, dNorth) * 180) / Math.PI,
  };
}

// metres travelled along the route after `nowMs`
function distanceAt(route, nowMs) {
  const t = Math.max(0, (nowMs - route.startedAt) / 1000);
  const { speedMps: v, total } = route;

  const slow = Math.min(route.decelM, total);
  const cruise = total - slow;
  const tCruise = cruise / v;

  if (t <= tCruise) {
    return v * t;
  }

  const slowTime = (2 * slow) / v; // linear slow-down from v to 0
  const tau = Math.min(t - tCruise, slowTime);

  return cruise + v * tau - (v / (2 * slowTime)) * tau * tau;
}

export function positionAt(route, nowMs) {
  if (route.total <= 0) {
    return { ...route.stop, arrived: true };
  }

  const s = distanceAt(route, nowMs);
  const f = Math.min(1, s / route.total);

  return {
    lat: route.start.lat + (route.stop.lat - route.start.lat) * f,
    lng: route.start.lng + (route.stop.lng - route.start.lng) * f,
    arrived: f >= 1,
  };
}
