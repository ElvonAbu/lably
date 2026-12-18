/**
 * tests/reverseGeocode.test.mjs   (CHANGED (Claude, street-address #2): NEW FILE)
 * The scientist's address on the patient's Found card must be a STREET when one exists, not just the city.
 * Offline (fake network):   node --test tests/reverseGeocode.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { reverseGeocodeAddress, parseGoogleStreet, parseGoogleAny } from "../services/reverseGeocode.js";

const ENV = { MAPBOX_ACCESS_TOKEN: "m", GOOGLE_MAPS_API_KEY: "g" };
// fake = ({mapboxStreet, mapboxBroad, google}) ; records every URL that was requested
function fakeNet({ mapboxStreet = { features: [] }, mapboxBroad = { features: [] }, google = { status: "ZERO_RESULTS", results: [] } }) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const u = String(url);
    const body = u.includes("mapbox") ? (u.includes("types=address,street") ? mapboxStreet : mapboxBroad) : google;
    return { ok: true, json: async () => body };
  };
  return { calls, restore: () => (globalThis.fetch = real) };
}
const city = { features: [{ properties: { name: "Lagos", place_formatted: "Nigeria" } }] };
const lekki = { features: [{ properties: { name: "Lekki", place_formatted: "Lagos, Nigeria" } }] };
const gStreet = { status: "OK", results: [
  { formatted_address: "J3H5+2F Lagos, Nigeria", types: ["plus_code"] },
  { formatted_address: "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria", types: ["street_address"] },
  { formatted_address: "Lagos, Nigeria", types: ["locality", "political"] },
] };

test("a Mapbox street/house answer wins and is requested with street-level types", async () => {
  const net = fakeNet({ mapboxStreet: { features: [{ properties: { full_address: "5 Allen Ave, Ikeja, Lagos, Nigeria" } }] }, google: gStreet });
  try {
    assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: ENV }), "5 Allen Ave, Ikeja, Lagos, Nigeria");
    assert.ok(net.calls.some((u) => u.includes("types=address,street")), "Mapbox must be asked for street-level only");
  } finally { net.restore(); }
});

test("Mapbox has only the city: the Google STREET is used (the bug that showed 'Lagos')", async () => {
  const net = fakeNet({ mapboxStreet: { features: [] }, mapboxBroad: city, google: gStreet });
  try {
    assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: ENV }), "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria");
  } finally { net.restore(); }
});

test("no street anywhere: an area label is used, never a plus code", async () => {
  const gArea = { status: "OK", results: [
    { formatted_address: "J3H5+2F Lagos, Nigeria", types: ["plus_code"] },
    { formatted_address: "Lekki Phase 1, Lagos, Nigeria", types: ["neighborhood", "political"] },
  ] };
  const net = fakeNet({ google: gArea });
  try {
    assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: ENV }), "Lekki Phase 1, Lagos, Nigeria");
  } finally { net.restore(); }
});

test("Google only returns a plus code: Mapbox's broader label is used", async () => {
  const net = fakeNet({ mapboxBroad: lekki, google: { status: "OK", results: [{ formatted_address: "J3H5+2F Lagos, Nigeria", types: ["plus_code"] }] } });
  try {
    assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: ENV }), "Lekki, Lagos, Nigeria");
  } finally { net.restore(); }
});

test("only Google configured, only Mapbox configured, and total failure", async () => {
  let net = fakeNet({ google: gStreet });
  try { assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: { GOOGLE_MAPS_API_KEY: "g" } }), "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria"); } finally { net.restore(); }
  net = fakeNet({ mapboxStreet: { features: [] }, mapboxBroad: lekki });
  try { assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: { MAPBOX_ACCESS_TOKEN: "m" } }), "Lekki, Lagos, Nigeria"); } finally { net.restore(); }
  net = fakeNet({});
  try { assert.equal(await reverseGeocodeAddress(6.45, 3.4, { env: ENV }), null); } finally { net.restore(); }
});

test("street parser ignores plus codes, cities and error statuses", () => {
  assert.equal(parseGoogleStreet(gStreet), "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria");
  assert.equal(parseGoogleStreet({ status: "OK", results: [{ formatted_address: "Lagos, Nigeria", types: ["locality"] }] }), null);
  assert.equal(parseGoogleStreet({ status: "REQUEST_DENIED", results: [] }), null);
  assert.equal(parseGoogleAny({ status: "OK", results: [{ formatted_address: "J3H5+2F Lagos", types: ["plus_code"] }] }), null);
});
