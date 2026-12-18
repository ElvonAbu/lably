import mongoose from "mongoose";

/**
 * One document per call. The BACKEND is the only authority on `status`.
 * RINGING -> ACCEPTED -> ENDED, or RINGING -> DECLINED | CANCELLED | MISSED, or FAILED.
 */
export const CALL_STATUSES = ["RINGING", "ACCEPTED", "ENDED", "DECLINED", "CANCELLED", "MISSED", "FAILED"];
export const ACTIVE_CALL = ["RINGING", "ACCEPTED"];

const CallSchema = new mongoose.Schema(
  {
    testRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "TestRequest", required: true, index: true },
    callerUserId: { type: String, required: true, index: true },
    calleeUserId: { type: String, required: true, index: true },
    callerRole: { type: String, enum: ["patient", "scientist"], required: true },
    calleeRole: { type: String, enum: ["patient", "scientist"], required: true },
    roomName: { type: String, required: true },
    provider: { type: String, default: "livekit" }, // livekit | daily | agora | vonage (chosen per call)
    providerData: { type: mongoose.Schema.Types.Mixed, default: {} }, // e.g. Daily room url, Vonage session id
    quality: { type: mongoose.Schema.Types.Mixed, default: {} }, // per-side audio stats + ratings, for comparing providers
    status: { type: String, enum: CALL_STATUSES, default: "RINGING", index: true },
    ringExpiresAt: { type: Date, required: true },
    acceptedAt: Date,
    endedAt: Date,
    endedBy: { type: String, default: null }, // "caller" | "callee" | "system"
    endReason: { type: String, default: null },
    durationSec: { type: Number, default: null },
    emptyChecks: { type: Number, default: 0 }, // sweeper: room empty counter
  },
  { timestamps: true }
);

export default mongoose.model("Call", CallSchema);
