import { memo, useEffect, useRef, useState } from "react";
import { Marker } from "react-map-gl";
import { formatDistance } from "../../utils/formatDistance";

import { positionAt } from "../../utils/riderRoute";

/*
 * The scientist on the map: a top-down purple motorbike with a rider
 * carrying a lab sample box. Whenever `lng/lat` change it glides to the new
 * position (instead of jumping) and turns to face the way it is travelling.
 *
 * Only this small component re-renders on every animation frame — the
 * big Map component does not.
 */

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Compass bearing (degrees, 0 = north) from one point to another.
function bearingBetween(from, to) {
  const dx = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  const dy = to.lat - from.lat;

  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function BikeIcon() {
  return (
    <svg viewBox="0 0 40 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="bikeJacket" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#A45CF8" />
          <stop offset="1" stopColor="#5A0BBA" />
        </linearGradient>
        <linearGradient id="bikeTank" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B07CFA" />
          <stop offset="1" stopColor="#6A18D8" />
        </linearGradient>
        <linearGradient id="bikeBox" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E6DEF5" />
        </linearGradient>
      </defs>

      {/* wheels */}
      <rect x="16.5" y="2" width="7" height="14" rx="3.5" fill="#1B1130" />
      <rect x="16" y="46" width="8" height="16" rx="4" fill="#1B1130" />

      {/* frame + tank */}
      <rect x="18" y="12" width="4" height="40" rx="2" fill="#3A2A5C" />
      <path
        d="M20 14c5 0 7 4 7 9.5S24.5 36 20 36s-7-7-7-12.5S15 14 20 14z"
        fill="url(#bikeTank)"
      />

      {/* handlebar + mirrors */}
      <rect x="4" y="19" width="32" height="3.2" rx="1.6" fill="#1B1130" />
      <circle cx="5" cy="17.5" r="2.4" fill="#B9A7DB" />
      <circle cx="35" cy="17.5" r="2.4" fill="#B9A7DB" />

      {/* arms */}
      <path d="M12 31 L7 21.5" stroke="#5A0BBA" strokeWidth="4.4" strokeLinecap="round" />
      <path d="M28 31 L33 21.5" stroke="#5A0BBA" strokeWidth="4.4" strokeLinecap="round" />

      {/* sample box on the back */}
      <rect x="9.5" y="41" width="21" height="15" rx="3.5" fill="url(#bikeBox)" stroke="#CFC3E8" strokeWidth="1" />
      <rect x="18.8" y="44" width="2.4" height="9" rx="1" fill="#7A11F1" />
      <rect x="15.5" y="47.3" width="9" height="2.4" rx="1" fill="#7A11F1" />

      {/* rider: shoulders + helmet */}
      <ellipse cx="20" cy="33" rx="10.5" ry="6.5" fill="url(#bikeJacket)" />
      <circle cx="20" cy="30.5" r="5.8" fill="#fff" />
      <path d="M15.2 28.8c1.400-1.800 3.100-2.600 4.800-2.600s3.400.8 4.800 2.600c-1.400-.6-3-.9-4.800-.9s-3.400.3-4.800.9z" fill="#7A11F1" />
    </svg>
  );
}

function PositionRiderMarker({ lng, lat, glideMs = 1000, distanceM = null, facing = null }) {
  const [position, setPosition] = useState({ lng, lat });

  // The marker is ALWAYS placed at its real lng/lat (the map keeps it there while
  // panning / zooming). It stays hidden while that spot is outside the visible
  // map and pops in the moment the zoom-out reaches it.
  const elementRef = useRef(null);
  const [revealed, setRevealed] = useState(
    typeof IntersectionObserver === "undefined"
  );

  useEffect(() => {
    const element = elementRef.current;
    if (revealed || !element || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [revealed]);
  const positionRef = useRef({ lng, lat });

  // Continuous (unwrapped) angle so the bike never spins the long way round.
  const [heading, setHeading] = useState(0);
  const headingRef = useRef(0);

  useEffect(() => {
    const from = positionRef.current;

    if (from.lng === lng && from.lat === lat) {
      return undefined;
    }

    const target = bearingBetween(from, { lng, lat });
    const current = headingRef.current;
    const delta = ((((target - current) % 360) + 540) % 360) - 180;

    headingRef.current = current + delta;
    queueMicrotask(() => setHeading(headingRef.current));

    const duration = prefersReducedMotion() ? 0 : glideMs;
    let frame = 0;
    let startTime = null;

    const step = (time) => {
      if (startTime === null) {
        startTime = time;
      }

      const t = duration === 0 ? 1 : Math.min(1, (time - startTime) / duration);

      const next = {
        lng: from.lng + (lng - from.lng) * t,
        lat: from.lat + (lat - from.lat) * t,
      };

      positionRef.current = next;
      setPosition(next);

      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };

    frame = requestAnimationFrame(step);

    return () => cancelAnimationFrame(frame);
  }, [lng, lat, glideMs]);

  return (
    <Marker
      longitude={position.lng}
      latitude={position.lat}
      anchor="center"
      style={{ zIndex: 2 }}
    >
      <div
        ref={elementRef}
        className={`rider-marker${revealed ? " rider-marker--in" : ""}`}
        aria-label="Scientist"
      >
        <span className="rider-marker-pulse" />
        <div
          className="rider-marker-bike"
          style={{ transform: `rotate(${facing ?? heading}deg)` }}
        >
          <BikeIcon />
        </div>

        {/* live distance to the patient; updates every time the backend reports a new position */}
        {distanceM != null && (
          <span className="rider-marker-distance">{formatDistance(distanceM)}</span>
        )}
      </div>
    </Marker>
  );
}

/*
 * Route mode (used while the scientist is simulated): the position is a pure
 * function of time, written straight onto the map marker every frame — no
 * React updates, so it glides smoothly instead of shaking — and the bike
 * slows down and stops exactly at the patient's pin.
 */
const ROUTE_MARKER_STYLE = { zIndex: 2 };

function RouteRiderMarkerBase({ route }) {
  const markerRef = useRef(null);

  // The marker's props must never change (a change would snap it back), so
  // its starting position is fixed once and everything after is imperative.
  const [initial] = useState(() => positionAt(route, Date.now()));

  useEffect(() => {
    let frame = 0;

    const step = () => {
      const p = positionAt(route, Date.now());

      markerRef.current?.setLngLat([p.lng, p.lat]);

      if (!p.arrived) {
        frame = requestAnimationFrame(step);
      }
    };

    step();

    return () => cancelAnimationFrame(frame);
  }, [route]);

  return (
    <Marker
      ref={markerRef}
      longitude={initial.lng}
      latitude={initial.lat}
      anchor="center"
      style={ROUTE_MARKER_STYLE}
    >
      <div className="rider-marker" aria-label="Scientist">
        <span className="rider-marker-pulse" />
        <div
          className="rider-marker-bike"
          style={{ transform: `rotate(${route.bearing}deg)` }}
        >
          <BikeIcon />
        </div>
      </div>
    </Marker>
  );
}

// Only a new route re-renders it; the once-a-second updates from the parent
// are ignored on purpose.
const RouteRiderMarker = memo(
  RouteRiderMarkerBase,
  (prev, next) => prev.route === next.route
);

function RiderMarker({ lng, lat, route, glideMs = 1000, distanceM = null, facing = null }) {
  if (route) {
    return <RouteRiderMarker key={route.startedAt} route={route} />;
  }

  // Plain positions (the live backend feed): glide between them, with the distance chip.
  return <PositionRiderMarker lng={lng} lat={lat} glideMs={glideMs} distanceM={distanceM} facing={facing} />;
}

export default RiderMarker;
