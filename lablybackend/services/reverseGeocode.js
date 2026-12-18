/**
 * services/reverseGeocode.js: turns the scientist's GPS position into a street address for
 * the patient's Found card. Mapbox first (MAPBOX_ACCESS_TOKEN), Google as the fallback
 * (GOOGLE_MAPS_API_KEY, the "Geocoding API" must be enabled for that key). Never throws:
 * no address just means the card shows no address line.
 *
 * CHANGED (Claude, street-address #1): this used to ask Mapbox for its closest match of ANY type and only fell back to
 * Google when Mapbox returned nothing. Where Mapbox has no street data (common in Lagos) it still answers, with just the
 * city, so Google was never asked and the Found card showed "Lagos, Nigeria" instead of a street. Now: street-level answers
 * are requested from BOTH providers at once (one wait, not two), Google "plus code" labels are skipped, and a city /
 * neighbourhood is only used when no street exists anywhere.
 * The two parse functions have no network in them and are tested offline.
 */
export function parseMapbox(json) {
  const p = json?.features?.[0]?.properties;
  return p?.full_address || [p?.name, p?.place_formatted].filter(Boolean).join(", ") || null;
}

export function parseGoogle(json) {
  return json?.status === "OK" ? json.results?.[0]?.formatted_address || null : null;
}


// CHANGED (Claude, street-address #1): street-level Google answer. Types that mean "an actual street / building".
const STREET_TYPES = new Set(["street_address", "route", "premise", "subpremise", "intersection"]);
const isPlusCode = (r) => (r?.types || []).includes("plus_code") || /^[A-Z0-9]{4,8}\+[A-Z0-9]{2,}/.test(r?.formatted_address || "");

export function parseGoogleStreet(json) {
  if (json?.status !== "OK") return null;
  const hit = (json.results || []).find((r) => r.formatted_address && !isPlusCode(r) && (r.types || []).some((t) => STREET_TYPES.has(t)));
  return hit?.formatted_address || null;
}

// Best non-street label (neighbourhood / area) that is not a plus code. Used only when no street exists.
export function parseGoogleAny(json) {
  if (json?.status !== "OK") return null;
  const hit = (json.results || []).find((r) => r.formatted_address && !isPlusCode(r));
  return hit?.formatted_address || null;
}

async function getJson(url, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocodeAddress(lat, lng, { timeoutMs = 2500, env = process.env } = {}) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;

  const mbToken = env.MAPBOX_ACCESS_TOKEN;
  const gKey = env.GOOGLE_MAPS_API_KEY;
  if (!mbToken && !gKey) return null;

  // CHANGED (Claude, street-address #1): `types` restricts Mapbox to street-level results (house address, then street).
  const mapboxUrl = (types) =>
    `https://api.mapbox.com/search/geocode/v6/reverse?longitude=${ln}&latitude=${la}&limit=1${types ? `&types=${types}` : ""}&access_token=${encodeURIComponent(mbToken)}`;
  const googleUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${la},${ln}&key=${encodeURIComponent(gKey)}`;

  // 1) street-level answers from both providers at once: one wait, not two.
  const [mbStreet, gJson] = await Promise.all([
    mbToken ? getJson(mapboxUrl("address,street"), timeoutMs) : null,
    gKey ? getJson(googleUrl, timeoutMs) : null,
  ]);
  const street = parseMapbox(mbStreet) || parseGoogleStreet(gJson);
  if (street) return street;

  // 2) no street data at this spot: the best area label from Google (never a plus code), then Mapbox's broader answer.
  const area = parseGoogleAny(gJson);
  if (area) return area;
  if (mbToken) return parseMapbox(await getJson(mapboxUrl(null), timeoutMs));
  return null;
}
