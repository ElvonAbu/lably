import TestRequest from "../models/TestRequest.js";
import ScientistOps from "../models/ScientistOps.js";
import { getParticipation, httpErr } from "./access.js";
import { emitJobUpdate } from "./realtime.js";
import { notifyEvent } from "./notifyEvents.js";
import { buildProgress, checkAdvance, makeSampleCode } from "./bookingProgressCore.js";

/**
 * services/bookingProgress.js: moves a booking along the timeline and tells the patient
 * (live over the socket as "job_update", plus a push for the two moments that matter).
 * The rules live in bookingProgressCore.js.
 */
const FIELDS = "Status createdAt acceptedAt scientistId supabaseUserId progress";

async function load(jobId) {
  return TestRequest.findById(jobId).select(FIELDS).lean();
}

/** Scientist taps "sample code" / "delivered to hub". Safe to call twice (the second call changes nothing). */
export async function advanceStep(jobId, userId, step) {
  const p = await getParticipation(jobId, userId); // 403 unless patient or matched scientist
  const job = await load(p.job._id);

  const check = checkAdvance({ step, role: p.role, job });
  if (!check.ok) throw httpErr(check.status, check.code);
  if (check.already) return buildProgress(job);

  const now = new Date();
  let set;
  let guard; // only write if this step is still empty, so double taps never re-issue the code
  if (step === "sample_code") {
    set = { "progress.sampleCodeAt": now, "progress.sampleCode": makeSampleCode() };
    guard = { "progress.sampleCodeAt": null };
  } else {
    // hub: the last stage, "thank you" follows straight away
    set = { "progress.hubAt": now, "progress.thankYouAt": now };
    guard = { "progress.hubAt": null };
  }

  const updated = await TestRequest.findOneAndUpdate({ _id: job._id, ...guard }, { $set: set }, { new: true }).lean();
  if (!updated) return buildProgress(await load(job._id)); // someone got there first

  emitJobUpdate(updated);
  // delivered to the hub = this scientist's part is finished: idle again, ready for the next booking
  if (step === "hub" && updated.scientistId) {
    ScientistOps.updateOne({ _id: updated.scientistId }, { $set: { isAvailable: true, currentJobId: null, claimedAt: null } }).catch(() => {});
  }
  if (step === "sample_code") notifyEvent(updated.supabaseUserId, "sample_code_patient", { jobId: String(updated._id) }).catch(() => {});
  else notifyEvent(updated.supabaseUserId, "hub_delivered_patient", { jobId: String(updated._id) }).catch(() => {});

  return buildProgress(updated);
}

/**
 * Payment confirmed. LABLY has no payment provider yet: when you add one (Paystack, Flutterwave, Stripe...),
 * call this from its webhook after checking the signature. Until then the dev route in
 * routes/bookingProgress.js (MATCH_DEV_KEY) can call it for testing. Only matters when PAYMENT_REQUIRED=true.
 */
export async function markPaid(jobId) {
  const job = await load(jobId);
  if (!job) throw httpErr(404, "not_found");
  if (!["Matched", "Approved"].includes(job.Status)) throw httpErr(409, "booking_not_active");

  const updated = await TestRequest.findOneAndUpdate(
    { _id: job._id, "progress.paymentAt": null },
    { $set: { "progress.paymentAt": new Date() } },
    { new: true }
  ).lean();
  if (updated) {
    emitJobUpdate(updated);
    notifyEvent(updated.supabaseUserId, "payment_received_patient", { jobId: String(updated._id) }).catch(() => {});
  }
  return buildProgress(updated || job);
}

export async function getProgress(jobId, userId) {
  const p = await getParticipation(jobId, userId);
  return buildProgress(await load(p.job._id));
}

/**
 * The matched scientist's phone reports where they are (every few seconds while on the way). The patient's map,
 * "590 m away" and "Arriving now" all follow this. Works with the email-link login, like the rest of the scientist page.
 */
export async function updateScientistLocation(jobId, userId, latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw httpErr(400, "bad_location");

  const p = await getParticipation(jobId, userId);
  if (p.role !== "scientist") throw httpErr(403, "scientist_only");
  if (!p.active) throw httpErr(409, "booking_not_active");

  const job = await load(p.job._id);
  await ScientistOps.updateOne({ _id: job.scientistId }, { $set: { latitude: lat, longitude: lng, lastLocationAt: new Date() } });
  return { ok: true };
}
