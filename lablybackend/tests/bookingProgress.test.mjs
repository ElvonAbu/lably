/**
 * tests/bookingProgress.test.mjs
 * Offline test of the booking timeline rules and the signed chat-file links.
 * No database, no network:   node --test tests/bookingProgress.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.jwtkey = "test-secret-not-real";

const { buildProgress, checkAdvance, makeSampleCode } = await import("../services/bookingProgressCore.js");
const { signChatFile, verifyChatFile, chatFilePath } = await import("../utils/chatFileSig.js");

const t0 = new Date("2026-11-20T10:00:00Z");
const t1 = new Date("2026-11-20T10:01:00Z");
const matched = { Status: "Matched", createdAt: t0, acceptedAt: t1, progress: {} };

test("a booking that nobody accepted yet only has 'booked'", () => {
  const { done } = buildProgress({ Status: "Searching", createdAt: t0, progress: {} }, { paymentRequired: false });
  assert.deepEqual(Object.keys(done), ["booked"]);
});

test("without a payment step, payment is done when the scientist is assigned", () => {
  const { done, paymentRequired } = buildProgress(matched, { paymentRequired: false });
  assert.equal(paymentRequired, false);
  assert.equal(done.assigned, t1.toISOString());
  assert.equal(done.payment, t1.toISOString());
  assert.equal(done.sample_code, undefined);
});

test("with PAYMENT_REQUIRED, payment waits for markPaid", () => {
  const { done } = buildProgress(matched, { paymentRequired: true });
  assert.equal(done.payment, undefined);
  const paid = buildProgress({ ...matched, progress: { paymentAt: t1 } }, { paymentRequired: true });
  assert.ok(paid.done.payment);
});

test("only the matched scientist can advance, in order", () => {
  const ok = (step, role, job = matched, paymentRequired = false) => checkAdvance({ step, role, job, paymentRequired });

  assert.equal(ok("sample_code", "patient").code, "scientist_only");
  assert.equal(ok("thank_you", "scientist").code, "bad_step");
  assert.equal(ok("hub", "scientist").code, "sample_code_first");
  assert.equal(ok("sample_code", "scientist").ok, true);
  assert.equal(ok("sample_code", "scientist", matched, true).code, "payment_pending");

  const withCode = { ...matched, progress: { sampleCodeAt: t1, sampleCode: "1234" } };
  assert.equal(ok("hub", "scientist", withCode).ok, true);
  assert.equal(ok("sample_code", "scientist", withCode).already, true); // double tap is harmless
  assert.equal(ok("sample_code", "scientist", { ...matched, Status: "Canceled" }).code, "booking_not_active");
});

test("hub completes 'thank you' and the code is returned", () => {
  const job = { ...matched, progress: { sampleCodeAt: t1, sampleCode: "4821", hubAt: t1, thankYouAt: t1 } };
  const p = buildProgress(job, { paymentRequired: false });
  assert.ok(p.done.hub && p.done.thank_you);
  assert.equal(p.sampleCode, "4821");
});

test("sample codes are 4 digits and never start with 0", () => {
  for (let i = 0; i < 500; i += 1) assert.match(makeSampleCode(), /^[1-9]\d{3}$/);
});

test("signed chat file links: valid, expired, tampered", () => {
  const { exp, sig } = signChatFile("abc123", 60);
  assert.equal(verifyChatFile("abc123", exp, sig), true);
  assert.equal(verifyChatFile("other", exp, sig), false); // different file
  const tampered = sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"); // always a different last character
  assert.equal(verifyChatFile("abc123", exp, tampered), false); // tampered
  assert.equal(verifyChatFile("abc123", exp, sig, Date.now() + 61_000), false); // expired
  assert.equal(verifyChatFile("abc123", "nope", sig), false);
  assert.match(chatFilePath("abc123"), /^\/chat-files\/abc123\?exp=\d+&sig=[0-9a-f]{64}$/);
});
