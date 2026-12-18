import express from "express";
import verifyActor from "../middlewares/verifyActor.js";
import devGuard from "../middlewares/devGuard.js";
import { wrap } from "../services/access.js";
import { advanceStep, getProgress, markPaid, updateScientistLocation } from "../services/bookingProgress.js";

/**
 * routes/bookingProgress.js   (mounted at /booking-progress)
 *   GET  /booking-progress/:jobId                  patient or matched scientist
 *        -> { done: { booked, assigned, payment, sample_code, hub, thank_you: ISO }, sampleCode, paymentRequired }
 *        (same shape as the Frontend's useBookingProgress().applyUpdate)
 *   POST /booking-progress/:jobId/sample_code      matched scientist: issues the sample code
 *   POST /booking-progress/:jobId/hub              matched scientist: delivered to the hub (also completes "thank you")
 *   POST /booking-progress/:jobId/location         matched scientist: { latitude, longitude } their live position
 *   POST /booking-progress/:jobId/payment-confirmed   payment provider / testing only (MATCH_DEV_KEY header, see devGuard)
 * Live: every change is also sent to the patient as the usual "job_update" socket event (job.progress).
 */
const router = express.Router();

// before the generic :step route, so "payment-confirmed" is not read as a step
router.post("/:jobId/payment-confirmed", devGuard, wrap(async (req, res) => {
  res.json(await markPaid(req.params.jobId));
}));

router.post("/:jobId/location", verifyActor, wrap(async (req, res) => {
  res.json(await updateScientistLocation(req.params.jobId, req.user.id, req.body?.latitude, req.body?.longitude));
}));

router.get("/:jobId", verifyActor, wrap(async (req, res) => {
  res.json(await getProgress(req.params.jobId, req.user.id));
}));

router.post("/:jobId/:step", verifyActor, wrap(async (req, res) => {
  res.json(await advanceStep(req.params.jobId, req.user.id, req.params.step));
}));

export default router;
