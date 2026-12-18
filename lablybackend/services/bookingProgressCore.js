/**
 * services/bookingProgressCore.js: the booking timeline rules, with no database in it
 * (so it can be tested offline: node --test tests/bookingProgress.test.mjs).
 *
 * Timeline (same keys as Frontend hooks/UseBookingProgress.js BOOKING_STEPS):
 *   booked -> assigned -> payment -> sample_code -> hub -> thank_you
 *
 *   booked       the request exists                      (TestRequest.createdAt)
 *   assigned     a scientist accepted                    (TestRequest.acceptedAt)
 *   payment      paid. When PAYMENT_REQUIRED=false there is no payment step, so it counts as done
 *                the moment a scientist is assigned. Otherwise (the default) the payment provider calls markPaid() (see bookingProgress.js).
 *   sample_code  the scientist issues the sample code     (progress.sampleCodeAt / sampleCode)
 *   hub          the scientist confirms the hub drop      (progress.hubAt)
 *   thank_you    set together with hub                    (progress.thankYouAt)
 */
import crypto from "crypto";

export const STEP_KEYS = ["booked", "assigned", "payment", "sample_code", "hub", "thank_you"];

/** Steps a scientist can push forward from the app. */
export const SCIENTIST_STEPS = ["sample_code", "hub"];

const iso = (d) => (d ? new Date(d).toISOString() : undefined);
// payment is required unless PAYMENT_REQUIRED=false is set in .env (use false only while testing without payment)
const paymentRequiredNow = () => process.env.PAYMENT_REQUIRED !== "false";

/** What the Frontend's applyUpdate() takes: { done: { key: ISO time }, sampleCode, paymentRequired } */
export function buildProgress(job, { paymentRequired = paymentRequiredNow() } = {}) {
  const p = job?.progress || {};
  const done = {};

  if (job?.createdAt) done.booked = iso(job.createdAt);
  if (job?.acceptedAt) done.assigned = iso(job.acceptedAt);

  const paidAt = p.paymentAt || (!paymentRequired && job?.acceptedAt) || null;
  if (paidAt) done.payment = iso(paidAt);

  if (p.sampleCodeAt) done.sample_code = iso(p.sampleCodeAt);
  if (p.hubAt) done.hub = iso(p.hubAt);
  if (p.thankYouAt) done.thank_you = iso(p.thankYouAt);

  return { done, sampleCode: p.sampleCode || null, paymentRequired };
}

/**
 * Can this person push `step` forward right now?
 * Returns { ok: true } | { ok: true, already: true } | { ok: false, status, code }
 */
export function checkAdvance({ step, role, job, paymentRequired = paymentRequiredNow() }) {
  if (!SCIENTIST_STEPS.includes(step)) return { ok: false, status: 400, code: "bad_step" };
  if (role !== "scientist") return { ok: false, status: 403, code: "scientist_only" };
  if (!["Matched", "Approved"].includes(job?.Status)) return { ok: false, status: 409, code: "booking_not_active" };

  const { done } = buildProgress(job, { paymentRequired });
  if (done[step]) return { ok: true, already: true };
  if (!done.payment) return { ok: false, status: 409, code: "payment_pending" };
  if (step === "hub" && !done.sample_code) return { ok: false, status: 409, code: "sample_code_first" };
  return { ok: true };
}

/** A 4-digit code that does not start with 0 (easy to read out and to write on a sample bag). */
export function makeSampleCode() {
  return String(crypto.randomInt(1000, 10000));
}
