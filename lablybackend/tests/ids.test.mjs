/**
 * tests/ids.test.mjs: sample ID / registration number formats and the address parsers.
 * Offline (no database, no network):   node --test tests/ids.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { formatSampleId, formatRegNo } from "../services/idFormats.js";
import { parseMapbox, parseGoogle, reverseGeocodeAddress } from "../services/reverseGeocode.js";

test("sample IDs look like the card's old placeholder and grow past 999", () => {
  assert.equal(formatSampleId(1, {}), "LABLY001NG");
  assert.equal(formatSampleId(42, {}), "LABLY042NG");
  assert.equal(formatSampleId(1234, {}), "LABLY1234NG");
  assert.equal(formatSampleId(7, { SAMPLE_ID_PREFIX: "LAB", SAMPLE_ID_SUFFIX: "", SAMPLE_ID_DIGITS: "5" }), "LAB00007");
});

test("registration numbers are year + running number", () => {
  assert.equal(formatRegNo(2026, 1), "202601");
  assert.equal(formatRegNo(2026, 12), "202612");
  assert.equal(formatRegNo(2026, 100), "2026100");
});

test("address parsers", () => {
  assert.equal(parseMapbox({ features: [{ properties: { full_address: "12 Allen Ave, Ikeja, Lagos, Nigeria" } }] }), "12 Allen Ave, Ikeja, Lagos, Nigeria");
  assert.equal(parseMapbox({ features: [{ properties: { name: "Allen Ave", place_formatted: "Ikeja, Lagos" } }] }), "Allen Ave, Ikeja, Lagos");
  assert.equal(parseMapbox({ features: [] }), null);
  assert.equal(parseMapbox(null), null);
  assert.equal(parseGoogle({ status: "OK", results: [{ formatted_address: "12 Allen Ave, Ikeja" }] }), "12 Allen Ave, Ikeja");
  assert.equal(parseGoogle({ status: "REQUEST_DENIED", results: [] }), null);
});

test("no keys or bad coordinates give no address, never an error", async () => {
  assert.equal(await reverseGeocodeAddress(6.6, 3.3, { env: {} }), null);
  assert.equal(await reverseGeocodeAddress("x", 3.3, { env: { MAPBOX_ACCESS_TOKEN: "t" } }), null);
});
